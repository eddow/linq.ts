import type { LxValue } from './lx-types'

export type JoinKind = 'inner' | 'left'

/**
 * Non-string iterable accepted as an in-memory query root or set-op `other` side.
 * Strings are `Iterable<string>` but ambiguous (chars vs a single row): `from()`
 * rejects them at runtime — `split`/`spread` first. Any other `Iterable`
 * (`Array`, `Set`, generator, `SyncQuerySource`) satisfies this.
 *
 * @example
 * ```ts
 * from([1, 2, 3]).toArray()        // ok
 * from(new Set([1, 2])).toArray()  // ok
 * // from("abc") — throws: split the string into rows first
 * ```
 */
export type IterableRoot<Entry> = Iterable<Entry> & { charAt?: never; split?: never }

/**
 * Runtime guard for {@link IterableRoot}: rejects strings, accepts other iterables.
 *
 * @param source - candidate root or set-op `other` side
 * @param op - operator name used in the thrown message (e.g. `'from'`)
 * @throws when `source` is a string, nullish, or lacks `Symbol.iterator`
 */
export function assertIterableRoot<Entry>(source: Iterable<Entry>, op: string): void {
	if (
		typeof source === 'string' ||
		source == null ||
		typeof source[Symbol.iterator] !== 'function'
	) {
		throw new Error(
			`${op}() accepts any non-string Iterable (Array, Set, generator): ` +
				`strings are ambiguous — split/spread them into rows first.`
		)
	}
}

export class InvalidOperationException extends Error {
	constructor(message: string) {
		super(message)
		this.name = 'InvalidOperationException'
	}
}

/**
 * Throw `InvalidOperationException` for an empty sequence.
 *
 * @param op - operator name in the message, e.g. `'first'`
 * @returns never — always throws
 * @throws {InvalidOperationException} `Sequence contains no elements (op)`
 */
export function throwEmpty(op: string): never {
	throw new InvalidOperationException(`Sequence contains no elements (${op})`)
}
/** Throws when a single-row operator sees a second row.
 *
 * @param op - operator name in the message, e.g. `'single'`
 * @returns never — always throws
 * @throws {InvalidOperationException} `Sequence contains more than one element (op)`
 */
export function throwMoreThanOne(op: string): never {
	throw new InvalidOperationException(`Sequence contains more than one element (${op})`)
}
/**
 * Throw `InvalidOperationException` for an out-of-range positional access.
 *
 * @param index - the rejected index
 * @returns never — always throws
 * @throws {InvalidOperationException} `Index N is out of range (elementAt)`
 */
export function throwOutOfRange(index: number): never {
	throw new InvalidOperationException(`Index ${index} is out of range (elementAt)`)
}
/**
 * Validate a non-negative integer operator argument (`skip`/`take`/`elementAt`/…).
 *
 * @param name - operator name in the message, e.g. `'skip'`
 * @param n - the argument to validate
 * @throws when `n` is not a non-negative integer
 */
export function validateIndexArg(name: string, n: number): void {
	if (!Number.isInteger(n) || n < 0) {
		throw new Error(`${name}(n) requires a non-negative integer, got ${n}`)
	}
}
/** JSON with sorted keys: `{b:1,a:2}` and `{a:2,b:1}` hash identically.
 * Value-equality for set ops / `distinct` / `contains` / `sequenceEqual`.
 *
 * @param value - any row, key, or scalar
 * @returns canonical JSON string used as a hash key
 * @example
 * ```ts
 * stableKey({ b: 1, a: 2 }) === stableKey({ a: 2, b: 1 }) // true
 * ```
 */
export function stableKey(value: unknown): string {
	if (value === null || typeof value !== 'object') {
		return JSON.stringify(value) ?? 'undefined'
	}
	if (Array.isArray(value)) {
		return `[${value.map(stableKey).join(',')}]`
	}
	const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
		a < b ? -1 : a > b ? 1 : 0
	)
	return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableKey(v)}`).join(',')}}`
}

/** Element accessors mirror C#: throwing variants vs OrDefault (dft ?? null). */
type Await<Async extends boolean, T> = Async extends true ? Promise<T> : T
/** Same flavour as the receiver: `QuerySource` when async, `SyncQuerySource` when sync. */
type SameFlavor<Async extends boolean, T> = Async extends true ? QuerySource<T> : SyncQuerySource<T>

/** Single shape shared by async (`QuerySource`) and sync (`SyncQuerySource`) sequences.
 * `Async=true` awaits terminals; `Async=false` returns values directly.
 * Group inners stay `SyncQuerySource` in both flavours: the selector is compiled (Knex) or run inline (Array), never awaited.
 *
 * Memory-only sequence ops live on `SyncQuerySource`, not here: `whereIndexed`,
 * `selectIndexed`, `append`, `prepend`, `skipWhile`, `takeWhile`, `skipLast`,
 * `takeLast`, `chunk`, `zip`, `selectMany`.
 * `reverse()` stays here (ordered reversal flips the ORDER BY chain);
 * `SyncQuerySource` is only implemented in-memory. */
interface QueryShape<Entry, Async extends boolean, Self> {
	/** Opaque provider provenance for this query root and its derived views.
	 * Read-only query sources expose this as `object`; writable sources
	 * (`WriteTarget`) narrow it to the owning `CUD` executor. Managed once
	 * per root (delegated from the wrapped pipeline) — never re-stored. */
	readonly owner: object
	/** Type-only entry witness shared by query and writable sources. */
	readonly entry?: Entry
	where(predicate: (entry: Entry) => boolean): Self
	select<Output>(selector: (entry: Entry) => Output): SameFlavor<Async, Output>
	toArray(): Await<Async, Entry[]>
	/** Row-by-row iteration without full buffering (cursor on remote providers). */
	first(predicate?: (entry: Entry) => boolean): Await<Async, Entry>
	firstOrDefault(
		predicate?: ((entry: Entry) => boolean) | null,
		dft?: Entry | null
	): Await<Async, Entry | null>
	single(predicate?: (entry: Entry) => boolean): Await<Async, Entry>
	singleOrDefault(
		predicate?: ((entry: Entry) => boolean) | null,
		dft?: Entry | null
	): Await<Async, Entry | null>
	last(predicate?: (entry: Entry) => boolean): Await<Async, Entry>
	lastOrDefault(
		predicate?: ((entry: Entry) => boolean) | null,
		dft?: Entry | null
	): Await<Async, Entry | null>
	elementAt(index: number): Await<Async, Entry>
	elementAtOrDefault(index: number, dft?: Entry | null): Await<Async, Entry | null>
	any(predicate?: (entry: Entry) => boolean): Await<Async, boolean>
	all(predicate: (entry: Entry) => boolean): Await<Async, boolean>
	contains(value: Entry): Await<Async, boolean>
	sequenceEqual(other: Self | IterableRoot<Entry>): Await<Async, boolean>
	unionBy<Key>(other: Self | IterableRoot<Entry>, keySelector: (entry: Entry) => Key): Self
	intersect(other: Self | IterableRoot<Entry>): Self
	intersectBy<Key>(other: Self | IterableRoot<Entry>, keySelector: (entry: Entry) => Key): Self
	except(other: Self | IterableRoot<Entry>): Self
	exceptBy<Key>(other: Self | IterableRoot<Entry>, keySelector: (entry: Entry) => Key): Self
	distinctBy<Key>(keySelector: (entry: Entry) => Key): Self
	concat(other: Self | IterableRoot<Entry>): Self
	union(other: Self | IterableRoot<Entry>): Self
	groupJoin<Inner, Key, Result>(
		inner: SameFlavor<Async, Inner> | IterableRoot<Inner>,
		outerKey: (entry: Entry) => Key,
		innerKey: (inner: Inner) => Key,
		result: (outer: Entry, group: SameFlavor<false, Inner>) => Result
	): SameFlavor<Async, Result>
	orderBy(selector: (entry: Entry) => any): Self
	orderByDescending(selector: (entry: Entry) => any): Self
	thenBy(selector: (entry: Entry) => any): Self
	thenByDescending(selector: (entry: Entry) => any): Self
	skip(n: number): Self
	take(n: number): Self
	distinct(): Self
	join<Inner, Key, Result>(
		inner: SameFlavor<Async, Inner> | IterableRoot<Inner>,
		outerKey: (entry: Entry) => Key,
		innerKey: (inner: Inner) => Key,
		result: (outer: Entry, inner: Inner | null) => Result,
		mode?: JoinKind
	): SameFlavor<Async, Result>
	groupBy<Key extends LxValue, Result>(
		keySelector: (entry: Entry) => Key,
		resultSelector: (key: Key, entries: SameFlavor<false, Entry>) => Result
	): SameFlavor<Async, Result>
	/**
	 * Keyed fold. SQL engines can only fold `SUM/COUNT/AVG/MIN/MAX` server-side;
	 * an arbitrary `func` needs the grouped aggregates downloaded first.
	 * TODO(compute-at-home): lower to `groupBy` + aggregates, run `func` client-side.
	 */
	aggregateBy<Key, Acc>(
		keySelector: (entry: Entry) => Key,
		seed: Acc,
		func: (acc: Acc, entry: Entry) => Acc
	): SameFlavor<Async, { key: Key; value: Acc }>
	defaultIfEmpty(dft?: Entry): Self
	/** Natural order — scalars only (`ORDER BY value`). Object rows have no
	 * default order: project a key first (`orderBy(u => u.age)`). */
	order(): Self
	/** Natural descending order — scalars only, see `order()`. */
	orderDescending(): Self
	countBy<Key>(keySelector: (entry: Entry) => Key): SameFlavor<Async, { key: Key; count: number }>
	toDictionary<Key, Element = Entry>(
		keySelector: (entry: Entry) => Key,
		elementSelector?: (entry: Entry) => Element
	): Await<Async, Map<Key, Element>>
	toLookup<Key, Element = Entry>(
		keySelector: (entry: Entry) => Key,
		elementSelector?: (entry: Entry) => Element
	): Await<Async, Map<Key, Element[]>>
	toHashSet(): Await<Async, Set<Entry>>
	toList(): Await<Async, Entry[]>
	cast<Output>(fn: (entry: Entry) => Output): SameFlavor<Async, Output>
	ofType<Output extends Entry>(guard: (entry: Entry) => entry is Output): SameFlavor<Async, Output>
	count(predicate?: (entry: Entry) => boolean): Await<Async, number>
	longCount(predicate?: (entry: Entry) => boolean): Await<Async, number>
	/** `sum()` with no selector folds the row itself — number rows only
	 * (`sum(u => u)` is the same call). A non-number selector return is a
	 * type error on every provider, not a Knex-only runtime throw. */
	sum(): Await<Async, number>
	sum(selector: (entry: Entry) => number): Await<Async, number>
	avg(): Await<Async, number>
	avg(selector: (entry: Entry) => number): Await<Async, number>
	average(): Await<Async, number>
	average(selector: (entry: Entry) => number): Await<Async, number>
	min(): Await<Async, number>
	min(selector: (entry: Entry) => number): Await<Async, number>
	max(): Await<Async, number>
	max(selector: (entry: Entry) => number): Await<Async, number>
	minBy<Key>(keySelector: (entry: Entry) => Key): Await<Async, Entry | null>
	maxBy<Key>(keySelector: (entry: Entry) => Key): Await<Async, Entry | null>
	aggregate<Acc>(
		seed: Acc,
		func: (acc: Acc, entry: Entry) => Acc,
		resultSelector?: (acc: Acc) => any
	): Await<Async, any>
}
export type EntryOf<Source extends { readonly entry?: unknown }> = Exclude<
	Source['entry'],
	undefined
>

export interface QuerySource<Entry> extends QueryShape<Entry, true, QuerySource<Entry>> {
	/** Row-by-row iteration without full buffering (cursor on remote providers). */
	[Symbol.asyncIterator](): AsyncIterator<Entry, void, void> | AsyncGenerator<Entry, void, void>
}
/**
 * In-memory-only sequence surface — positional or cursor ops with no
 * relational meaning. Only implemented in-memory; SQL providers don't stub
 * these, they simply don't exist on `QuerySource`.
 */
export interface SyncQuerySource<Entry> extends QueryShape<Entry, false, SyncQuerySource<Entry>> {
	whereIndexed(predicate: (entry: Entry, index: number) => boolean): SyncQuerySource<Entry>
	selectIndexed<Output>(selector: (entry: Entry, index: number) => Output): SyncQuerySource<Output>
	reverse(): SyncQuerySource<Entry>
	append(entry: Entry): SyncQuerySource<Entry>
	prepend(entry: Entry): SyncQuerySource<Entry>
	skipWhile(predicate: (entry: Entry) => boolean): SyncQuerySource<Entry>
	takeWhile(predicate: (entry: Entry) => boolean): SyncQuerySource<Entry>
	skipLast(n: number): SyncQuerySource<Entry>
	takeLast(n: number): SyncQuerySource<Entry>
	chunk(size: number): SyncQuerySource<Entry[]>
	zip<Other, Result>(
		other: SyncQuerySource<Other> | IterableRoot<Other>,
		selector: (a: Entry, b: Other) => Result
	): SyncQuerySource<Result>
	/**
	 * In-memory flat-map over a nested collection per row (`x.tags`).
	 * No relational form: there is no nested table per row to join against.
	 * The ORM equivalent is `join` (correlated) or `groupJoin` (grouped).
	 * `lq` multi-`from` over member collections uses this in-memory only.
	 */
	selectMany<Output>(
		selector: (entry: Entry) => SyncQuerySource<Output> | Output[] | Iterable<Output>
	): SyncQuerySource<Output>
}
export type Ordering<Entry> = { selector: (entry: Entry) => any; direction: 'asc' | 'desc' }
export function compareBy<Entry>(a: Entry, b: Entry, orders: Ordering<any>[]): number {
	for (const { selector, direction } of orders) {
		const av = selector(a)
		const bv = selector(b)
		const c = av < bv ? -1 : av > bv ? 1 : 0
		if (c !== 0) return direction === 'asc' ? c : -c
	}
	return 0
}
export interface QueryProvider {
	/**
	 * Provider entry point. The parameter is `never` so each provider narrows
	 * it: the in-memory provider accepts any {@link IterableRoot} (Array, Set,
	 * generator — never `string`); table-bound providers (Knex) take a table
	 * name. Method bivariance keeps both assignable here.
	 */
	from<Entry>(source: never): QuerySource<Entry>
	range(start: number, count: number): QuerySource<number>
	repeat<T>(value: T, count: number): QuerySource<T>
	empty<T>(): QuerySource<T>
}
/** Shared `OrDefault` helpers + throw-stubs, formerly on `AQuerySource`.
 * Providers implement `QuerySource` directly and call these — no inheritance,
 * no `protected source: any`, no `get knex()` leak into core. */
export function firstOrDefaultImpl<Entry>(
	source: Pick<QuerySource<Entry>, 'first'>,
	predicate?: ((entry: Entry) => boolean) | null,
	dft?: Entry | null
): Promise<Entry | null> {
	try {
		const p = typeof predicate === 'function' ? predicate : undefined
		return (p ? source.first(p) : source.first()).catch(() => dft ?? null)
	} catch {
		return Promise.resolve(dft ?? null)
	}
}

export function singleOrDefaultImpl<Entry>(
	source: Pick<QuerySource<Entry>, 'single'>,
	predicate?: ((entry: Entry) => boolean) | null,
	dft?: Entry | null
): Promise<Entry | null> {
	try {
		const p = typeof predicate === 'function' ? predicate : undefined
		return (p ? source.single(p) : source.single()).catch((e) => {
			if (e instanceof InvalidOperationException && e.message.includes('more than one')) throw e
			return dft ?? null
		})
	} catch (e) {
		if (e instanceof InvalidOperationException && e.message.includes('more than one')) throw e
		return Promise.resolve(dft ?? null)
	}
}

export function lastOrDefaultImpl<Entry>(
	source: Pick<QuerySource<Entry>, 'last'>,
	predicate?: ((entry: Entry) => boolean) | null,
	dft?: Entry | null
): Promise<Entry | null> {
	try {
		const p = typeof predicate === 'function' ? predicate : undefined
		return (p ? source.last(p) : source.last()).catch(() => dft ?? null)
	} catch {
		return Promise.resolve(dft ?? null)
	}
}

export function elementAtOrDefaultImpl<Entry>(
	source: Pick<QuerySource<Entry>, 'elementAt'>,
	index: number,
	dft?: Entry | null
): Promise<Entry | null> {
	try {
		return source.elementAt(index).catch(() => dft ?? null)
	} catch {
		return Promise.resolve(dft ?? null)
	}
}

/** One-shot throw-stub for provider-unsupported `QuerySource` members. */
export function unsupported(op: string): never {
	throw new Error(`${op} is not supported by this provider: materialize with toArray() first`)
}

/**
 * Build a `Map` from rows, last-wins on duplicate keys.
 * Shared by every `toDictionary` (sync + async, memory + SQL): providers only
 * supply already-materialized `rows`, so sync/async and `execute()` vs
 * `toArray()` vs `rows()` differences stay at the call site.
 *
 * @param rows - materialized rows to index
 * @param keySelector - key per row
 * @param elementSelector - value per row (defaults to the row itself)
 * @returns `Map` preserving first-seen key order, last value wins
 * @example
 * ```ts
 * buildDictionary([{ id: 1 }], (u) => u.id) // Map { 1 => { id: 1 } }
 * ```
 */
export function buildDictionary<Entry, Key, Element = Entry>(
	rows: Iterable<Entry>,
	keySelector: (entry: Entry) => Key,
	elementSelector?: (entry: Entry) => Element
): Map<Key, Element> {
	const out = new Map<Key, Element>()
	for (const row of rows) {
		out.set(keySelector(row), (elementSelector ? elementSelector(row) : row) as unknown as Element)
	}
	return out
}

/**
 * Build a `Map` of key to row-group, preserving first-seen key order.
 * Shared by every `toLookup`: providers only supply already-materialized `rows`.
 *
 * @param rows - materialized rows to group
 * @param keySelector - group key per row
 * @param elementSelector - value per row (defaults to the row itself)
 * @returns `Map` of key to its rows in encounter order
 * @example
 * ```ts
 * buildLookup(users, (u) => u.dept) // Map { 'HR' => [...], 'IT' => [...] }
 * ```
 */
export function buildLookup<Entry, Key, Element = Entry>(
	rows: Iterable<Entry>,
	keySelector: (entry: Entry) => Key,
	elementSelector?: (entry: Entry) => Element
): Map<Key, Element[]> {
	const out = new Map<Key, Element[]>()
	for (const row of rows) {
		const k = keySelector(row)
		const v = (elementSelector ? elementSelector(row) : row) as unknown as Element
		const g = out.get(k)
		if (g) g.push(v)
		else out.set(k, [v])
	}
	return out
}

/**
 * Build a value-equality `Set` from rows (`stableKey`, not reference equality).
 * Shared by every `toHashSet`: providers only supply already-materialized `rows`.
 *
 * @param rows - materialized rows to dedupe
 * @returns `Set` of first-seen rows by value equality
 * @example
 * ```ts
 * buildHashSet([{ a: 1 }, { a: 1 }]) // Set with one row
 * ```
 */
export function buildHashSet<Entry>(rows: Iterable<Entry>): Set<Entry> {
	const seen = new Set<string>()
	const out = new Set<Entry>()
	for (const row of rows) {
		const k = stableKey(row)
		if (seen.has(k)) continue
		seen.add(k)
		out.add(row)
	}
	return out
}
