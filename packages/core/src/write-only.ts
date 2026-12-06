import type { IterableRoot, JoinKind, Predicate, QuerySource, SyncQuerySource } from './query'

/**
 * Shared marker identifying deferred write commands. A class carries the
 * marker by defining this property (or symbol key) — the {@link isWriteOnlySource}
 * probe and {@link assertReadableSource} guard consult the marker rather than
 * `instanceof`, so imported/generated bundles and provider wrappers cooperate
 * across module copies.
 *
 * Third-party read sources simply lack the marker and keep existing behavior.
 * Regular `QuerySource` implementations MUST NOT define it.
 */
export const WRITE_ONLY_SOURCE = Symbol.for('linq.ts/write-only-source')

/** Result mode selected by the first supported terminal on a write source. */
export type WriteResultMode = 'count' | 'rows'

/**
 * Pending per-command write options (task 3.2).
 *
 * Reuses the shared CUD option fields where supported: `expected: 'one'`
 * cardinality, `allowFullTable` whole-table opt-in — plus an open
 * `extra` record for provider/version fields (e.g. expected record versions
 * from the `add-versioned-cud` change). Unknown keys and unavailable fields
 * reject as explicit validation errors when configured via `writeOptions()`.
 */
export interface WriteCommandOptions {
	/** Cardinality contract for update/delete (`expected: 'one'` rejects 0 or 2+ matches). */
	expected?: 'one'
	/** Whole-table opt-in for predicate-free update/delete (never implied). */
	allowFullTable?: boolean
	/** Provider/version-specific fields, validated by the executing provider. */
	extra?: Record<string, unknown>
}

/** Pending-options box shared by `writeOptions()` and the write executor. */
export interface PendingWriteOptions {
	options: WriteCommandOptions | null
}

/**
 * Validate and normalize a `writeOptions()` argument.
 *
 * @throws when the value is not an object, carries unknown top-level keys,
 * or carries `expected`/`allowFullTable` of the wrong shape. Version fields
 * ride in `extra` and are validated by the executing provider at dispatch.
 */
export function normalizeWriteOptions(options: unknown): WriteCommandOptions {
	if (options == null || typeof options !== 'object' || Array.isArray(options)) {
		throw new Error(
			`writeOptions() requires an options object with 'expected' | 'allowFullTable' | 'extra' fields.`
		)
	}
	const known = new Set(['expected', 'allowFullTable', 'extra'])
	for (const key of Object.keys(options as Record<string, unknown>)) {
		if (!known.has(key)) {
			throw new Error(
				`writeOptions() unknown option '${key}': supported fields are 'expected' | 'allowFullTable' | 'extra'.`
			)
		}
	}
	const raw = options as Partial<WriteCommandOptions>
	if (raw.expected !== undefined && raw.expected !== 'one') {
		throw new Error(
			`writeOptions() 'expected' must be 'one' when supplied, got ${String(raw.expected)}.`
		)
	}
	if (raw.allowFullTable !== undefined && typeof raw.allowFullTable !== 'boolean') {
		throw new Error(`writeOptions() 'allowFullTable' must be a boolean when supplied.`)
	}
	if (raw.extra !== undefined) {
		if (raw.extra == null || typeof raw.extra !== 'object' || Array.isArray(raw.extra)) {
			throw new Error(
				`writeOptions() 'extra' must be a record of provider-specific fields when supplied.`
			)
		}
	}
	return {
		...(raw.expected !== undefined ? { expected: raw.expected } : {}),
		...(raw.allowFullTable !== undefined ? { allowFullTable: raw.allowFullTable } : {}),
		...(raw.extra !== undefined ? { extra: { ...(raw.extra as Record<string, unknown>) } } : {}),
	}
}

/** Executor for one deferred write command. */
export interface WriteExecutor<Entry> {
	/**
	 * Run the command, returning the affected count. Must not execute more
	 * than once per source instance — the source, not the executor, owns
	 * single-execution.
	 */
	runCount(): Promise<number>
	/**
	 * Run the command, returning affected snapshots. `rows` mode caches the
	 * snapshots for later count-from-length; `count` mode never captures them.
	 */
	runRows(): Promise<readonly Entry[]>
}

/**
 * Synchronous `writeOptions(source, options)` helper (task 3.2).
 *
 * Validates `source` is a pending write-only command and `options` carries
 * only supported fields, then configures the command in place and returns it
 * for chaining. Rejects read sources and configuration after execution starts.
 * Never executes. Unknown/unavailable fields reject via `normalizeWriteOptions`
 * or at dispatch when the provider reports them unsupported.
 */
export function writeOptions<Entry>(
	source: QuerySource<Entry> | WriteOnlyQuerySource<Entry>,
	options: WriteCommandOptions
): WriteOnlyQuerySource<Entry> {
	if (!isWriteOnlySource(source) || !(source instanceof WriteOnlyQuerySource)) {
		throw new Error(
			`writeOptions() requires a pending write-only command source ` +
				`(lq update/delete/insert result); read sources and completed shapes are not configurable.`
		)
	}
	source.configureWriteOptions(normalizeWriteOptions(options))
	return source
}

/**
 * Whether `value` is a deferred write command (marker probe, not `instanceof`).
 */
export function isWriteOnlySource(value: unknown): boolean {
	if (value == null || (typeof value !== 'object' && typeof value !== 'function')) return false
	const marker = (value as Record<PropertyKey, unknown>)[WRITE_ONLY_SOURCE]
	// Direct marker (own or inherited) wins.
	if (marker === true) return true
	if (marker !== undefined) return false
	// Provider wrappers forward the marker as an own or inherited boolean.
	return (value as { isWriteOnly?: unknown }).isWriteOnly === true
}

/**
 * Reject write-only sources at any read/source ingestion boundary. Runs
 * before structural `QuerySource` detection, iterable probes, automatic
 * materialization, or empty-source short circuits.
 *
 * @param source - candidate source about to be consumed
 * @param op - operator name used in the thrown message (e.g. `'from'`)
 * @throws when `source` carries the write-only marker (fresh or completed)
 */
export function assertReadableSource(source: unknown, op: string): void {
	if (isWriteOnlySource(source)) {
		throw new Error(
			`${op}() does not accept a write-only command source: ` +
				`commands execute once via count()/toArray()/await, and their ` +
				`cached results (if any) cannot feed another query. ` +
				`Materialize rows explicitly (await cmd.toArray()) and pass the array instead.`
		)
	}
}

/**
 * Clone a row snapshot so the retained cache, executor-owned values, and each
 * consumer's array never alias each other. Uses `structuredClone` with a JSON
 * fallback (provider values are JSON-shaped rows; see `mem.ts cloneRow`).
 */
export function cloneSnapshot<Entry>(row: Entry): Entry {
	if (row !== null && typeof row === 'object') {
		const sc = (globalThis as { structuredClone?: <T>(value: T) => T }).structuredClone
		if (typeof sc === 'function') {
			try {
				return sc(row)
			} catch {
				// fall through to JSON clone
			}
		}
		return JSON.parse(JSON.stringify(row)) as Entry
	}
	return row
}

/**
 * Deferred write command implementing the public {@link QuerySource} surface.
 *
 * Lifecycle: `idle` → (`running` + chosen mode) → `completed` | `failed`.
 * One instance executes at most once: the mode and pending promise are
 * installed synchronously at `count()`/`toArray()` time, so reentrant and
 * concurrent consumers join one execution. Success retains the affected count
 * and — in rows mode — detached snapshots; failures are retained and rethrown
 * without retry. Consuming the outcome never executes again; construct a new
 * instance for another intentional execution.
 *
 * Result modes: predicate-less `count()` selects count mode (no snapshots
 * captured — later `toArray()` rejects with a result-mode error, even across
 * completion). `toArray()` selects rows mode (snapshots cached; later `count()`
 * serves the cached length). Rows-mode consumers each receive a fresh deep
 * copy, so mutating a returned row cannot corrupt the retained cache or other
 * consumers' arrays. `then` delegates to predicate-less `count()`, so
 * `await cmd`, `Promise.resolve(cmd)`, async returns, and `Promise.all` all
 * share count-mode execution.
 *
 * All other `QuerySource` members throw unsupported-operation errors without
 * consuming the instance or selecting a mode (see task 1.3).
 */
export class WriteOnlyQuerySource<Entry> implements QuerySource<Entry> {
	/** Capability marker (see {@link WRITE_ONLY_SOURCE}). */
	readonly [WRITE_ONLY_SOURCE] = true as const
	/** Type-only entry witness shared with query sources. */
	readonly entry?: Entry
	/** Opaque provider provenance for the owning root/executor. */
	readonly owner: object

	private state: 'idle' | 'running' | 'completed' | 'failed' = 'idle'
	private mode: WriteResultMode | null = null
	private pending: Promise<number | readonly Entry[]> | null = null
	private countResult: number | null = null
	private rowsResult: readonly Entry[] | null = null
	private failure: unknown = null

	/**
	 * Pending write options configured via `writeOptions()`.
	 * Read by the LQ executor when building the dispatched command; the
	 * source never applies them itself. Immutable once execution starts.
	 */
	readonly pendingWriteOptions: PendingWriteOptions = { options: null }

	constructor(
		private readonly executor: WriteExecutor<Entry>,
		options?: { owner?: object; pendingWriteOptions?: PendingWriteOptions }
	) {
		this.owner = options?.owner ?? {}
		if (options?.pendingWriteOptions) {
			// Share the box by reference: `writeOptions()` configures the
			// source in place and the LQ executor reads the same box at
			// dispatch. A snapshot would freeze options at construction.
			;(this as { pendingWriteOptions: PendingWriteOptions }).pendingWriteOptions =
				options.pendingWriteOptions
		}
	}

	/** Whether a terminal has started (or finished) execution. */
	get hasStartedExecution(): boolean {
		return this.state !== 'idle'
	}

	/**
	 * Configure pending per-command options in place (see `writeOptions()`).
	 * Rejects after execution starts; merges shallowly over existing pending
	 * fields. Synchronous — never executes.
	 */
	configureWriteOptions(options: WriteCommandOptions): void {
		if (this.state !== 'idle') {
			throw new Error(`writeOptions() cannot configure a write command after execution starts.`)
		}
		const current = this.pendingWriteOptions.options ?? {}
		this.pendingWriteOptions.options = {
			...current,
			...options,
			...(options.extra !== undefined || current.extra !== undefined
				? { extra: { ...(current.extra ?? {}), ...(options.extra ?? {}) } }
				: {}),
		}
	}

	private unsupported(op: string): never {
		throw new Error(
			`${op} is not supported on a write-only command source: ` +
				`consume it with count(), toArray(), or await (affected count).`
		)
	}

	private dispatch(mode: WriteResultMode): Promise<number | readonly Entry[]> {
		if (this.state === 'completed' || this.state === 'failed') {
			return this.reuse(mode)
		}
		if (this.state === 'running') {
			return this.joinPending(mode)
		}
		// idle → install synchronously before dispatching in a microtask,
		// so reentrant/concurrent consumers share one execution.
		this.state = 'running'
		this.mode = mode
		const run = mode === 'count' ? this.executor.runCount() : this.executor.runRows()
		this.pending = run.then(
			(result) => {
				if (mode === 'count') {
					this.countResult = result as number
				} else {
					// Detach on retain: executor-owned rows must not alias the cache.
					this.rowsResult = (result as readonly Entry[]).map(cloneSnapshot)
				}
				this.state = 'completed'
				return result
			},
			(err) => {
				this.failure = err
				this.state = 'failed'
				throw err
			}
		)
		return this.pending
	}

	private reuse(mode: WriteResultMode): Promise<number | readonly Entry[]> {
		if (this.state === 'failed') throw this.failure
		if (mode === 'count' && this.countResult !== null) return Promise.resolve(this.countResult)
		if (mode === 'rows' && this.rowsResult !== null) return Promise.resolve(this.rowsResult)
		if (mode === 'count' && this.rowsResult !== null) return Promise.resolve(this.rowsResult.length)
		throw new Error(
			`toArray() after count() is not supported on a write-only command source: ` +
				`count mode captures no row snapshots. Consume a new command for rows.`
		)
	}

	private joinPending(mode: WriteResultMode): Promise<number | readonly Entry[]> {
		if (this.mode === 'count' && mode === 'rows') {
			return (this.pending as Promise<number>).then(() => {
				throw new Error(
					`toArray() after count() is not supported on a write-only command source: ` +
						`count mode captures no row snapshots. Consume a new command for rows.`
				)
			})
		}
		if (this.mode === 'rows' && mode === 'count') {
			return (this.pending as Promise<readonly Entry[]>).then((rows) => rows.length)
		}
		return this.pending as Promise<number | readonly Entry[]>
	}

	/** Trigger (or share) count-mode execution. A predicate rejects — no filtering on writes. */
	count(predicate?: Predicate<Entry>): Promise<number> {
		if (predicate !== undefined) {
			throw new Error(
				`count(predicate) is not supported on a write-only command source: ` +
					`the command already counted its affected rows; pass no predicate.`
			)
		}
		const out = this.dispatch('count')
		if (this.mode === 'rows' || (this.state !== 'running' && this.rowsResult !== null)) {
			return out.then((rows) => (typeof rows === 'number' ? rows : rows.length))
		}
		return out as Promise<number>
	}

	/** Trigger (or share) rows-mode execution. Each consumer gets a fresh deep copy. */
	toArray(): Promise<Entry[]> {
		const out = this.dispatch('rows')
		return out.then((rows) => {
			if (typeof rows === 'number') {
				throw new Error(
					`toArray() after count() is not supported on a write-only command source: ` +
						`count mode captures no row snapshots. Consume a new command for rows.`
				)
			}
			// Detach on serve: caller mutation must not corrupt the cache.
			return (rows as readonly Entry[]).map(cloneSnapshot)
		})
	}

	/**
	 * `await cmd`, `Promise.resolve(cmd)`, async returns, and `Promise.all`
	 * all execute (once) as the affected count.
	 *
	 * Intentional thenable (see `noThenProperty` suppression rationale below).
	 */
	// biome-ignore lint/suspicious/noThenProperty: WriteOnlyQuerySource is intentionally thenable — await-as-count is the specified result surface (spec: write-only-query-source "Awaitable write-only source").
	then<TResult1 = number, TResult2 = never>(
		onfulfilled?: ((value: number) => TResult1 | PromiseLike<TResult1>) | null,
		onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
	): Promise<TResult1 | TResult2> {
		return this.count().then(onfulfilled, onrejected)
	}

	// -- Unsupported QuerySource members: throw without consuming or selecting a mode. --
	where(_predicate: Predicate<Entry>): QuerySource<Entry> {
		return this.unsupported('where')
	}
	select<Output>(_selector: (entry: Entry) => Output): QuerySource<Output> {
		return this.unsupported('select')
	}
	first(_predicate?: Predicate<Entry>): Promise<Entry> {
		throw this.unsupported('first')
	}
	firstOrDefault(_predicate?: Predicate<Entry> | null, _dft?: Entry | null): Promise<Entry | null> {
		throw this.unsupported('firstOrDefault')
	}
	single(_predicate?: Predicate<Entry>): Promise<Entry> {
		throw this.unsupported('single')
	}
	singleOrDefault(
		_predicate?: Predicate<Entry> | null,
		_dft?: Entry | null
	): Promise<Entry | null> {
		throw this.unsupported('singleOrDefault')
	}
	last(_predicate?: Predicate<Entry>): Promise<Entry> {
		throw this.unsupported('last')
	}
	lastOrDefault(_predicate?: Predicate<Entry> | null, _dft?: Entry | null): Promise<Entry | null> {
		throw this.unsupported('lastOrDefault')
	}
	elementAt(_index: number): Promise<Entry> {
		throw this.unsupported('elementAt')
	}
	elementAtOrDefault(_index: number, _dft?: Entry | null): Promise<Entry | null> {
		throw this.unsupported('elementAtOrDefault')
	}
	any(_predicate?: Predicate<Entry>): Promise<boolean> {
		throw this.unsupported('any')
	}
	all(_predicate: Predicate<Entry>): Promise<boolean> {
		throw this.unsupported('all')
	}
	contains(_value: Entry): Promise<boolean> {
		throw this.unsupported('contains')
	}
	sequenceEqual(_other: QuerySource<Entry> | IterableRoot<Entry>): Promise<boolean> {
		throw this.unsupported('sequenceEqual')
	}
	unionBy<Key>(
		_other: QuerySource<Entry> | IterableRoot<Entry>,
		_keySelector: (entry: Entry) => Key
	): QuerySource<Entry> {
		return this.unsupported('unionBy')
	}
	intersect(_other: QuerySource<Entry> | IterableRoot<Entry>): QuerySource<Entry> {
		return this.unsupported('intersect')
	}
	intersectBy<Key>(
		_other: QuerySource<Entry> | IterableRoot<Entry>,
		_keySelector: (entry: Entry) => Key
	): QuerySource<Entry> {
		return this.unsupported('intersectBy')
	}
	except(_other: QuerySource<Entry> | IterableRoot<Entry>): QuerySource<Entry> {
		return this.unsupported('except')
	}
	exceptBy<Key>(
		_other: QuerySource<Entry> | IterableRoot<Entry>,
		_keySelector: (entry: Entry) => Key
	): QuerySource<Entry> {
		return this.unsupported('exceptBy')
	}
	distinctBy<Key>(_keySelector: (entry: Entry) => Key): QuerySource<Entry> {
		return this.unsupported('distinctBy')
	}
	concat(_other: QuerySource<Entry> | IterableRoot<Entry>): QuerySource<Entry> {
		return this.unsupported('concat')
	}
	union(_other: QuerySource<Entry> | IterableRoot<Entry>): QuerySource<Entry> {
		return this.unsupported('union')
	}
	groupJoin<Inner, Key, Result>(
		_inner: QuerySource<Inner> | IterableRoot<Inner>,
		_outerKey: (entry: Entry) => Key,
		_innerKey: (inner: Inner) => Key,
		_result: (outer: Entry, group: SyncQuerySource<Inner>) => Result
	): QuerySource<Result> {
		return this.unsupported('groupJoin')
	}
	orderBy(_selector: (entry: Entry) => unknown): QuerySource<Entry> {
		return this.unsupported('orderBy')
	}
	orderByDescending(_selector: (entry: Entry) => unknown): QuerySource<Entry> {
		return this.unsupported('orderByDescending')
	}
	thenBy(_selector: (entry: Entry) => unknown): QuerySource<Entry> {
		return this.unsupported('thenBy')
	}
	thenByDescending(_selector: (entry: Entry) => unknown): QuerySource<Entry> {
		return this.unsupported('thenByDescending')
	}
	skip(_n: number): QuerySource<Entry> {
		return this.unsupported('skip')
	}
	take(_n: number): QuerySource<Entry> {
		return this.unsupported('take')
	}
	distinct(): QuerySource<Entry> {
		return this.unsupported('distinct')
	}
	join<Inner, Key, Result>(
		_inner: QuerySource<Inner> | IterableRoot<Inner>,
		_outerKey: (entry: Entry) => Key,
		_innerKey: (inner: Inner) => Key,
		_result: (outer: Entry, inner: Inner | null) => Result,
		_mode?: JoinKind
	): QuerySource<Result> {
		return this.unsupported('join')
	}
	groupBy<Key, Result>(
		_keySelector: (entry: Entry) => Key,
		_resultSelector: (key: Key, entries: SyncQuerySource<Entry>) => Result
	): QuerySource<Result> {
		return this.unsupported('groupBy')
	}
	aggregateBy<Key, Acc>(
		_keySelector: (entry: Entry) => Key,
		_seed: Acc,
		_func: (acc: Acc, entry: Entry) => Acc
	): QuerySource<{ key: Key; value: Acc }> {
		return this.unsupported('aggregateBy')
	}
	defaultIfEmpty(_dft?: Entry): QuerySource<Entry> {
		return this.unsupported('defaultIfEmpty')
	}
	order(): QuerySource<Entry> {
		return this.unsupported('order')
	}
	orderDescending(): QuerySource<Entry> {
		return this.unsupported('orderDescending')
	}
	countBy<Key>(_keySelector: (entry: Entry) => Key): QuerySource<{ key: Key; count: number }> {
		return this.unsupported('countBy')
	}
	toDictionary<Key, Element = Entry>(
		_keySelector: (entry: Entry) => Key,
		_elementSelector?: (entry: Entry) => Element
	): Promise<Map<Key, Element>> {
		throw this.unsupported('toDictionary')
	}
	toLookup<Key, Element = Entry>(
		_keySelector: (entry: Entry) => Key,
		_elementSelector?: (entry: Entry) => Element
	): Promise<Map<Key, Element[]>> {
		throw this.unsupported('toLookup')
	}
	toHashSet(): Promise<Set<Entry>> {
		throw this.unsupported('toHashSet')
	}
	toList(): Promise<Entry[]> {
		throw this.unsupported('toList')
	}
	cast<Output>(_fn: (entry: Entry) => Output): QuerySource<Output> {
		return this.unsupported('cast')
	}
	ofType<Output extends Entry>(_guard: (entry: Entry) => entry is Output): QuerySource<Output> {
		return this.unsupported('ofType')
	}
	longCount(_predicate?: Predicate<Entry>): Promise<number> {
		throw this.unsupported('longCount')
	}
	sum(): Promise<number>
	sum(_selector: (entry: Entry) => number): Promise<number>
	sum(_selector?: (entry: Entry) => number): Promise<number> {
		throw this.unsupported('sum')
	}
	avg(): Promise<number>
	avg(_selector: (entry: Entry) => number): Promise<number>
	avg(_selector?: (entry: Entry) => number): Promise<number> {
		throw this.unsupported('avg')
	}
	average(): Promise<number>
	average(_selector: (entry: Entry) => number): Promise<number>
	average(_selector?: (entry: Entry) => number): Promise<number> {
		throw this.unsupported('average')
	}
	min(): Promise<number>
	min(_selector: (entry: Entry) => number): Promise<number>
	min(_selector?: (entry: Entry) => number): Promise<number> {
		throw this.unsupported('min')
	}
	max(): Promise<number>
	max(_selector: (entry: Entry) => number): Promise<number>
	max(_selector?: (entry: Entry) => number): Promise<number> {
		throw this.unsupported('max')
	}
	minBy<Key>(_keySelector: (entry: Entry) => Key): Promise<Entry | null> {
		throw this.unsupported('minBy')
	}
	maxBy<Key>(_keySelector: (entry: Entry) => Key): Promise<Entry | null> {
		throw this.unsupported('maxBy')
	}
	aggregate<Acc>(
		_seed: Acc,
		_func: (acc: Acc, entry: Entry) => Acc,
		_resultSelector?: (acc: Acc) => unknown
	): Promise<unknown> {
		throw this.unsupported('aggregate')
	}
	// Non-generator async-iterator member: must throw without executing.
	// (A `*` generator with no `yield` trips `useYield`; a plain async
	// method returning `never` keeps the throwing contract and stays
	// structurally compatible with `for await` protocol checks.)
	// biome-ignore lint/correctness/useYield: intentional never-yielding async-iterator — all write-only iteration must throw without executing.
	async *[Symbol.asyncIterator](): AsyncGenerator<Entry, void, void> {
		throw this.unsupported('async iteration')
	}
}
