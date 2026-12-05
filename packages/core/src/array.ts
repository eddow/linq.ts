import type { LxValue } from './lx-types'
import {
	compareBy,
	InvalidOperationException,
	type JoinKind,
	type Ordering,
	type QueryProvider,
	type QuerySource,
	type IterableRoot,
	assertIterableRoot,
	type SyncQuerySource,
	stableKey,
	throwEmpty,
	throwMoreThanOne,
	throwOutOfRange,
	validateIndexArg,
} from './query'

export { stableKey, assertIterableRoot, type IterableRoot } from './query'

type ArrayOp<Entry> =
	| { kind: 'where'; predicate: (entry: Entry) => boolean }
	| { kind: 'whereIndexed'; predicate: (entry: Entry, index: number) => boolean }
	| { kind: 'order'; orders: Ordering<Entry>[] }
	| { kind: 'skip'; n: number }
	| { kind: 'take'; n: number }
	| { kind: 'distinct' }
	| { kind: 'distinctBy'; key: (entry: Entry) => unknown; comparer?: (a: any, b: any) => boolean }
	| { kind: 'skipWhile'; predicate: (entry: Entry) => boolean }
	| { kind: 'takeWhile'; predicate: (entry: Entry) => boolean }
	| { kind: 'reverse' }
	| { kind: 'append'; entry: Entry }
	| { kind: 'prepend'; entry: Entry }
	| { kind: 'skipLast'; n: number }
	| { kind: 'takeLast'; n: number }
	| { kind: 'concatAfter'; other: Iterable<Entry> }
	| { kind: 'mapIndexed'; selector: (entry: Entry, index: number) => unknown }
	| { kind: 'defaultIfEmpty'; dft?: Entry; hasDefault: boolean }

function validateSkipTake(name: 'skip' | 'take', n: number): void {
	if (!Number.isInteger(n) || n < 0) {
		throw new Error(`${name}(n) requires a non-negative integer, got ${n}`)
	}
}

function* whereStage<Entry>(
	source: Iterable<Entry>,
	predicate: (entry: Entry) => boolean
): Generator<Entry> {
	for (const row of source) {
		if (predicate(row)) {
			yield row
		}
	}
}

function* skipStage<Entry>(source: Iterable<Entry>, n: number): Generator<Entry> {
	let skipped = 0
	for (const row of source) {
		if (skipped < n) {
			skipped++
			continue
		}
		yield row
	}
}

function* takeStage<Entry>(source: Iterable<Entry>, n: number): Generator<Entry> {
	if (n <= 0) {
		return
	}
	// Pull exactly min(n, available): check the cap before pulling so
	// `where.take(1)` invokes the predicate once, not twice (no probe pull).
	const it = source[Symbol.iterator]()
	let taken = 0
	while (taken < n) {
		const next = it.next()
		if (next.done) {
			return
		}
		yield next.value
		taken++
	}
}

function* distinctStage<Entry>(source: Iterable<Entry>): Generator<Entry> {
	const seen = new Set<string>()
	for (const row of source) {
		const k = stableKey(row)
		if (seen.has(k)) {
			continue
		}
		seen.add(k)
		yield row
	}
}

function* orderStage<Entry>(source: Iterable<Entry>, orders: Ordering<Entry>[]): Generator<Entry> {
	const buffered = [...source]
	buffered.sort((a, b) => compareBy(a, b, orders))
	yield* buffered
}

function* whereIndexedStage<Entry>(
	source: Iterable<Entry>,
	predicate: (entry: Entry, index: number) => boolean
): Generator<Entry> {
	let i = 0
	for (const row of source) {
		if (predicate(row, i)) yield row
		i++
	}
}

function* mapIndexedStage<Entry, Output>(
	source: Iterable<Entry>,
	selector: (entry: Entry, index: number) => Output
): Generator<Output> {
	let i = 0
	for (const row of source) {
		yield selector(row, i)
		i++
	}
}

function keyEquals<Key>(
	comparer: ((a: Key, b: Key) => boolean) | undefined
): (a: Key, b: Key) => boolean {
	if (comparer) return comparer
	return (a, b) => stableKey(a) === stableKey(b)
}

function* distinctByStage<Entry>(
	source: Iterable<Entry>,
	key: (entry: Entry) => unknown,
	comparer?: (a: any, b: any) => boolean
): Generator<Entry> {
	if (!comparer) {
		const seen = new Set<string>()
		for (const row of source) {
			const k = stableKey(key(row))
			if (seen.has(k)) continue
			seen.add(k)
			yield row
		}
		return
	}
	const seenKeys: unknown[] = []
	for (const row of source) {
		const k = key(row)
		if (seenKeys.some((s) => comparer(s, k))) continue
		seenKeys.push(k)
		yield row
	}
}

function* defaultIfEmptyStage<Entry>(
	source: Iterable<Entry>,
	dft: Entry | undefined,
	hasDefault: boolean
): Generator<Entry> {
	let empty = true
	for (const row of source) {
		empty = false
		yield row
	}
	if (empty && hasDefault) yield dft as Entry
}

function* skipWhileStage<Entry>(
	source: Iterable<Entry>,
	predicate: (entry: Entry) => boolean
): Generator<Entry> {
	let skipping = true
	for (const row of source) {
		if (skipping && predicate(row)) continue
		skipping = false
		yield row
	}
}

function* takeWhileStage<Entry>(
	source: Iterable<Entry>,
	predicate: (entry: Entry) => boolean
): Generator<Entry> {
	for (const row of source) {
		if (!predicate(row)) return
		yield row
	}
}

function* reverseStage<Entry>(source: Iterable<Entry>): Generator<Entry> {
	const buf = [...source]
	for (let i = buf.length - 1; i >= 0; i--) yield buf[i]
}

function* skipLastStage<Entry>(source: Iterable<Entry>, n: number): Generator<Entry> {
	if (n <= 0) {
		yield* source
		return
	}
	const buf: Entry[] = []
	for (const row of source) {
		buf.push(row)
		if (buf.length > n) yield buf.shift() as Entry
	}
}

function* takeLastStage<Entry>(source: Iterable<Entry>, n: number): Generator<Entry> {
	if (n <= 0) return
	const buf: Entry[] = []
	for (const row of source) {
		buf.push(row)
		if (buf.length > n) buf.shift()
	}
	yield* buf
}

function* concatStage<Entry>(source: Iterable<Entry>, other: Iterable<Entry>): Generator<Entry> {
	yield* source
	yield* other
}

/**
 * Snapshot an `other` side into rows. `SyncQuerySource` (which is itself
 * iterable) is probed via `toArray()` first — never spread directly, so its
 * pipeline runs instead of iterating op objects. Plain iterables yield fresh
 * iterators per pull; one-shot generators stream once (documented C# semantics).
 */
function isSyncSource<Entry>(other: unknown): other is SyncQuerySource<Entry> {
	// NOTE: Node 22+ added `Iterator.prototype.toArray`, so generators answer to
	// the `toArray` sniff but are plain one-shot iterables. `where` discriminates
	// a real sync pipeline from an iterable with a native `toArray`.
	return (
		other != null &&
		typeof (other as SyncQuerySource<Entry>).toArray === 'function' &&
		typeof (other as SyncQuerySource<Entry>).where === 'function'
	)
}

/** A promise-returning query source (async providers): `toArray` fn AND no sync iterator. */
function isAsyncSource<Entry>(other: unknown): other is QuerySource<Entry> {
	return (
		other != null &&
		typeof (other as QuerySource<Entry>).toArray === 'function' &&
		typeof (other as Iterable<Entry>)[Symbol.iterator] !== 'function'
	)
}

function toRows<Entry>(other: SyncQuerySource<Entry> | IterableRoot<Entry>): Entry[] {
	if (isSyncSource(other)) return other.toArray()
	assertIterableRoot(other as Iterable<Entry>, 'set operation other')
	return [...(other as Iterable<Entry>)]
}

/**
 * Optional O(1) membership probe on a read-only root. A root MAY expose
 * `has(entry): boolean` (e.g. a wrapper around `Set`); set combinators consult
 * it before snapshotting the inner side.
 *
 * NOTE: a native `Set<Entry>.has` is reference-equality, but set ops use
 * value-equality (`stableKey`). So even on the probe path we snapshot
 * `toRows(other)` into key space once — the win is a single O(m) snapshot with
 * O(1) per-outer-row tests, instead of an O(n) scan per outer row.
 */
type HasProbe<Entry> = { has(entry: Entry): boolean }
function hasProbe<Entry>(other: SyncQuerySource<Entry> | IterableRoot<Entry>): HasProbe<Entry> | null {
	const cand = other as Partial<HasProbe<Entry>>
	if (other != null && typeof cand.has === 'function') return cand as HasProbe<Entry>
	return null
}

/**
 * Snapshot `other` into a `stableKey` set for O(n+m) membership tests.
 * When `other` exposes `has` (and no custom comparer overrides equality), the
 * inner side is still pulled once — `Set`/re-iterable roots stream directly.
 */
function keySet<Entry>(other: SyncQuerySource<Entry> | IterableRoot<Entry>): Set<string> {
	return new Set(toRows(other).map(stableKey))
}

/**
 * In-memory query root over any re-iterable `Iterable`.
 *
 * One-shot semantics (C# parity): a one-shot generator root streams on the first
 * terminal pull; a second terminal pull yields `[]` — the root is NOT memoized.
 * `range/repeat/empty` are re-iterable by construction (fresh iterator per pull).
 */
export class DirectQuerySource<Entry> implements SyncQuerySource<Entry> {
	constructor(
		private root: Iterable<Entry>,
		private ops: ArrayOp<Entry>[] = []
	) {}
	/** The in-memory root, for provider introspection/CUD discrimination. */
	get rootRef(): Iterable<Entry> {
		return this.root
	}
	*[Symbol.iterator](): Generator<Entry, void, void> {
		yield* this.execute()
	}
	private cloneWithOp(op: ArrayOp<Entry>): DirectQuerySource<Entry> {
		return new DirectQuerySource<Entry>(this.root, [...this.ops, op])
	}
	private execute(): Iterable<Entry> {
		let current: Iterable<Entry> = this.root
		for (const op of this.ops) {
			const upstream = current
			switch (op.kind) {
				case 'where':
					current = whereStage(upstream, op.predicate)
					break
				case 'skip':
					current = skipStage(upstream, op.n)
					break
				case 'take':
					current = takeStage(upstream, op.n)
					break
				case 'distinct':
					current = distinctStage(upstream)
					break
				case 'order':
					current = orderStage(upstream, op.orders)
					break
				case 'whereIndexed':
					current = whereIndexedStage(upstream, op.predicate)
					break
				case 'distinctBy':
					current = distinctByStage(upstream, op.key, op.comparer)
					break
				case 'defaultIfEmpty':
					current = defaultIfEmptyStage(upstream, op.dft, op.hasDefault)
					break
				case 'skipWhile':
					current = skipWhileStage(upstream, op.predicate)
					break
				case 'takeWhile':
					current = takeWhileStage(upstream, op.predicate)
					break
				case 'reverse':
					current = reverseStage(upstream)
					break
				case 'append':
					current = concatStage(upstream, [op.entry])
					break
				case 'prepend':
					current = concatStage([op.entry], upstream)
					break
				case 'skipLast':
					current = skipLastStage(upstream, op.n)
					break
				case 'takeLast':
					current = takeLastStage(upstream, op.n)
					break
				case 'concatAfter':
					current = concatStage(upstream, op.other)
					break
				case 'mapIndexed':
					current = mapIndexedStage(upstream, op.selector as (entry: Entry, index: number) => Entry)
					break
			}
		}
		return current
	}
	where(predicate: (entry: Entry) => boolean): SyncQuerySource<Entry> {
		return this.cloneWithOp({ kind: 'where', predicate })
	}
	whereIndexed(predicate: (entry: Entry, index: number) => boolean): SyncQuerySource<Entry> {
		return this.cloneWithOp({ kind: 'whereIndexed', predicate })
	}
	select<Output>(selector: (entry: Entry) => Output): SyncQuerySource<Output> {
		const upstream = this.execute()
		function* mapped(): Generator<Output> {
			for (const row of upstream) yield selector(row)
		}
		return new DirectQuerySource<Output>(mapped())
	}
	selectIndexed<Output>(
		selector: (entry: Entry, index: number) => Output
	): SyncQuerySource<Output> {
		return new DirectQuerySource<Output>(mapIndexedStage(this.execute(), selector))
	}
	toArray(): Entry[] {
		return [...this.execute()]
	}
	first(predicate?: (entry: Entry) => boolean): Entry {
		const src = predicate ? whereStage(this.execute(), predicate) : this.execute()
		for (const row of src) return row
		return throwEmpty('first')
	}
	firstOrDefault(predicate?: ((entry: Entry) => boolean) | null, dft?: Entry | null): Entry | null {
		try {
			return typeof predicate === 'function' ? this.first(predicate) : this.first()
		} catch {
			return dft ?? null
		}
	}
	single(predicate?: (entry: Entry) => boolean): Entry {
		const src = predicate ? whereStage(this.execute(), predicate) : this.execute()
		let found = false
		let val: Entry = undefined as unknown as Entry
		for (const row of src) {
			if (found) throwMoreThanOne('single')
			found = true
			val = row
		}
		if (!found) throwEmpty('single')
		return val
	}
	singleOrDefault(
		predicate?: ((entry: Entry) => boolean) | null,
		dft?: Entry | null
	): Entry | null {
		try {
			return typeof predicate === 'function' ? this.single(predicate) : this.single()
		} catch (e) {
			if (e instanceof InvalidOperationException && e.message.includes('more than one')) throw e
			return dft ?? null
		}
	}
	last(predicate?: (entry: Entry) => boolean): Entry {
		const src = predicate ? whereStage(this.execute(), predicate) : this.execute()
		let found = false
		let val: Entry = undefined as unknown as Entry
		for (const row of src) {
			found = true
			val = row
		}
		if (!found) throwEmpty('last')
		return val
	}
	lastOrDefault(predicate?: ((entry: Entry) => boolean) | null, dft?: Entry | null): Entry | null {
		try {
			return typeof predicate === 'function' ? this.last(predicate) : this.last()
		} catch {
			return dft ?? null
		}
	}
	elementAt(index: number): Entry {
		validateIndexArg('elementAt', index)
		let i = 0
		for (const row of this.execute()) {
			if (i === index) return row
			i++
		}
		return throwOutOfRange(index)
	}
	elementAtOrDefault(index: number, dft?: Entry | null): Entry | null {
		try {
			return this.elementAt(index)
		} catch {
			return dft ?? null
		}
	}
	any(predicate?: (entry: Entry) => boolean): boolean {
		for (const row of this.execute()) {
			if (!predicate || predicate(row)) return true
		}
		return false
	}
	all(predicate: (entry: Entry) => boolean): boolean {
		for (const row of this.execute()) {
			if (!predicate(row)) return false
		}
		return true
	}
	contains(value: Entry): boolean {
		const k = stableKey(value)
		for (const row of this.execute()) {
			if (stableKey(row) === k) return true
		}
		return false
	}
	sequenceEqual(other: SyncQuerySource<Entry> | IterableRoot<Entry>): boolean {
		const a = [...this.execute()]
		const b = toRows(other)
		if (a.length !== b.length) return false
		for (let i = 0; i < a.length; i++) if (stableKey(a[i]) !== stableKey(b[i])) return false
		return true
	}
	concat(other: SyncQuerySource<Entry> | IterableRoot<Entry>): SyncQuerySource<Entry> {
		// Stays lazy: `other` is yielded at pull time (one-shot `other` consumed once).
		if (isSyncSource(other)) {
			return this.cloneWithOp({
				kind: 'concatAfter',
				other: other.toArray(),
			})
		}
		assertIterableRoot(other as Iterable<Entry>, 'concat other')
		return this.cloneWithOp({ kind: 'concatAfter', other: other as Iterable<Entry> })
	}
	union(other: SyncQuerySource<Entry> | IterableRoot<Entry>): SyncQuerySource<Entry> {
		const self = this
		function* gen(): Generator<Entry> {
			const seen = new Set<string>()
			for (const row of [...self.execute(), ...toRows(other)]) {
				const k = stableKey(row)
				if (!seen.has(k)) {
					seen.add(k)
					yield row
				}
			}
		}
		return new DirectQuerySource<Entry>(gen())
	}
	unionBy<Key>(
		other: SyncQuerySource<Entry> | IterableRoot<Entry>,
		keySelector: (entry: Entry) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Entry> {
		const self = this
		function* gen(): Generator<Entry> {
			const eq = keyEquals(comparer)
			const seenKeys: Key[] = []
			const seenRows = new Set<string>()
			// Outer rows first (deduped).
			for (const row of self.execute()) {
				const k = keySelector(row)
				if (comparer) {
					if (seenKeys.some((s) => eq(s, k))) continue
					seenKeys.push(k)
				} else {
					const hk = stableKey(k)
					if (seenRows.has(hk)) continue
					seenRows.add(hk)
				}
				yield row
			}
			// Then inner rows whose key hasn't been seen.
			for (const row of toRows(other)) {
				const k = keySelector(row)
				if (comparer) {
					if (seenKeys.some((s) => eq(s, k))) continue
					seenKeys.push(k)
				} else {
					const hk = stableKey(k)
					if (seenRows.has(hk)) continue
					seenRows.add(hk)
				}
				yield row
			}
		}
		return new DirectQuerySource<Entry>(gen())
	}
	intersect(other: SyncQuerySource<Entry> | IterableRoot<Entry>): SyncQuerySource<Entry> {
		const self = this
		function* gen(): Generator<Entry> {
			// `has`-probe path: when the inner side exposes `has`, `keySet` builds
			// the snapshot from a single pull of it (documented in the probe test);
			// membership is then O(1) per outer row instead of an O(n) scan.
			void hasProbe(other)
			const b = keySet(other)
			const seen = new Set<string>()
			for (const row of self.execute()) {
				const k = stableKey(row)
				if (b.has(k) && !seen.has(k)) {
					seen.add(k)
					yield row
				}
			}
		}
		return new DirectQuerySource<Entry>(gen())
	}
	intersectBy<Key>(
		other: SyncQuerySource<Entry> | IterableRoot<Entry>,
		keySelector: (entry: Entry) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Entry> {
		const self = this
		function* gen(): Generator<Entry> {
			// `has`-probe path (no-comparer): hash inner keys once, probe O(1)
			// per outer row instead of scanning (native `Set.has` alone would be
			// reference-equality; `stableKey` space keeps value-equality).
			const innerKeys = comparer
				? null
				: new Set(toRows(other).map((r) => stableKey(keySelector(r))))
			const others = comparer ? toRows(other).map((r) => keySelector(r)) : null
			const eq = keyEquals(comparer)
			const seenKeys: Key[] = []
			const seen = new Set<string>()
			for (const row of self.execute()) {
				const k = keySelector(row)
				const hit = comparer
					? (others as Key[]).some((o) => eq(o, k))
					: (innerKeys as Set<string>).has(stableKey(k))
				const dup = comparer ? seenKeys.some((sv) => eq(sv, k)) : seen.has(stableKey(k))
				if (hit && !dup) {
					if (comparer) seenKeys.push(k)
					else seen.add(stableKey(k))
					yield row
				}
			}
		}
		return new DirectQuerySource<Entry>(gen())
	}
	except(other: SyncQuerySource<Entry> | IterableRoot<Entry>): SyncQuerySource<Entry> {
		const self = this
		function* gen(): Generator<Entry> {
			const b = keySet(other)
			const seen = new Set<string>()
			for (const row of self.execute()) {
				const k = stableKey(row)
				if (!b.has(k) && !seen.has(k)) {
					seen.add(k)
					yield row
				}
			}
		}
		return new DirectQuerySource<Entry>(gen())
	}
	exceptBy<Key>(
		other: SyncQuerySource<Entry> | IterableRoot<Entry>,
		keySelector: (entry: Entry) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Entry> {
		const self = this
		function* gen(): Generator<Entry> {
			// `has`-probe path (no-comparer): hash inner keys once, probe O(1)
			// per outer row instead of scanning (native `Set.has` alone would be
			// reference-equality; `stableKey` space keeps value-equality).
			const innerKeys = comparer
				? null
				: new Set(toRows(other).map((r) => stableKey(keySelector(r))))
			const others = comparer ? toRows(other).map((r) => keySelector(r)) : null
			const eq = keyEquals(comparer)
			const seenKeys: Key[] = []
			const seen = new Set<string>()
			for (const row of self.execute()) {
				const k = keySelector(row)
				const hit = comparer
					? (others as Key[]).some((o) => eq(o, k))
					: (innerKeys as Set<string>).has(stableKey(k))
				const dup = comparer ? seenKeys.some((sv) => eq(sv, k)) : seen.has(stableKey(k))
				if (!hit && !dup) {
					if (comparer) seenKeys.push(k)
					else seen.add(stableKey(k))
					yield row
				}
			}
		}
		return new DirectQuerySource<Entry>(gen())
	}
	distinctBy<Key>(
		keySelector: (entry: Entry) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Entry> {
		return this.cloneWithOp({
			kind: 'distinctBy',
			key: keySelector as (entry: Entry) => unknown,
			comparer: comparer as ((a: any, b: any) => boolean) | undefined,
		})
	}
	reverse(): SyncQuerySource<Entry> {
		return this.cloneWithOp({ kind: 'reverse' })
	}
	append(entry: Entry): SyncQuerySource<Entry> {
		return this.cloneWithOp({ kind: 'append', entry })
	}
	prepend(entry: Entry): SyncQuerySource<Entry> {
		return this.cloneWithOp({ kind: 'prepend', entry })
	}
	skipWhile(predicate: (entry: Entry) => boolean): SyncQuerySource<Entry> {
		return this.cloneWithOp({ kind: 'skipWhile', predicate })
	}
	takeWhile(predicate: (entry: Entry) => boolean): SyncQuerySource<Entry> {
		return this.cloneWithOp({ kind: 'takeWhile', predicate })
	}
	skipLast(n: number): SyncQuerySource<Entry> {
		validateIndexArg('skipLast', n)
		return this.cloneWithOp({ kind: 'skipLast', n })
	}
	takeLast(n: number): SyncQuerySource<Entry> {
		validateIndexArg('takeLast', n)
		return this.cloneWithOp({ kind: 'takeLast', n })
	}
	chunk(size: number): SyncQuerySource<Entry[]> {
		if (!Number.isInteger(size) || size <= 0)
			throw new Error(`chunk(size) requires a positive integer, got ${size}`)
		const out: Entry[][] = []
		let cur: Entry[] = []
		for (const row of this.execute()) {
			cur.push(row)
			if (cur.length === size) {
				out.push(cur)
				cur = []
			}
		}
		if (cur.length > 0) out.push(cur)
		return new DirectQuerySource<Entry[]>(out)
	}
	zip<Other, Result>(
		other: SyncQuerySource<Other> | IterableRoot<Other>,
		selector: (a: Entry, b: Other) => Result
	): SyncQuerySource<Result> {
		const b = toRows(other)
		const out: Result[] = []
		const it = this.execute()[Symbol.iterator]()
		for (const y of b) {
			const n = it.next()
			if (n.done) break
			out.push(selector(n.value, y))
		}
		return new DirectQuerySource<Result>(out)
	}
	selectMany<Output>(
		selector: (entry: Entry) => SyncQuerySource<Output> | Output[] | Iterable<Output>
	): SyncQuerySource<Output> {
		function* flat(self: DirectQuerySource<Entry>): Generator<Output> {
			for (const row of self.execute()) {
				const inner = selector(row)
				const it: Iterable<Output> =
					inner instanceof DirectQuerySource ? inner.toArray() : (inner as Iterable<Output>)
				yield* it
			}
		}
		return new DirectQuerySource<Output>(flat(this))
	}
	groupJoin<Inner, Key, Result>(
		inner: SyncQuerySource<Inner> | IterableRoot<Inner>,
		outerKey: (entry: Entry) => Key,
		innerKey: (inner: Inner) => Key,
		result: (outer: Entry, group: SyncQuerySource<Inner>) => Result
	): SyncQuerySource<Result> {
		const self = this
		function* gen(): Generator<Result> {
			const innerRows = toRows(inner)
			const index = new Map<string, Inner[]>()
			for (const row of innerRows) {
				const k = stableKey(innerKey(row))
				const g = index.get(k) ?? []
				g.push(row)
				index.set(k, g)
			}
			for (const o of self.execute()) {
				const grp = index.get(stableKey(outerKey(o))) ?? []
				yield result(o, new DirectQuerySource<Inner>(grp))
			}
		}
		return new DirectQuerySource<Result>(gen())
	}
	orderBy(selector: (entry: Entry) => any): SyncQuerySource<Entry> {
		const kept = this.ops.filter((op) => op.kind !== 'order')
		return new DirectQuerySource<Entry>(this.root, [
			...kept,
			{ kind: 'order', orders: [{ selector, direction: 'asc' }] },
		])
	}
	orderByDescending(selector: (entry: Entry) => any): SyncQuerySource<Entry> {
		const kept = this.ops.filter((op) => op.kind !== 'order')
		return new DirectQuerySource<Entry>(this.root, [
			...kept,
			{ kind: 'order', orders: [{ selector, direction: 'desc' }] },
		])
	}
	thenBy(selector: (entry: Entry) => any): SyncQuerySource<Entry> {
		const last = this.ops[this.ops.length - 1]
		if (last?.kind === 'order')
			return new DirectQuerySource<Entry>(this.root, [
				...this.ops.slice(0, -1),
				{ kind: 'order', orders: [...last.orders, { selector, direction: 'asc' }] },
			])
		return this.cloneWithOp({ kind: 'order', orders: [{ selector, direction: 'asc' }] })
	}
	thenByDescending(selector: (entry: Entry) => any): SyncQuerySource<Entry> {
		const last = this.ops[this.ops.length - 1]
		if (last?.kind === 'order')
			return new DirectQuerySource<Entry>(this.root, [
				...this.ops.slice(0, -1),
				{ kind: 'order', orders: [...last.orders, { selector, direction: 'desc' }] },
			])
		return this.cloneWithOp({ kind: 'order', orders: [{ selector, direction: 'desc' }] })
	}
	skip(n: number): SyncQuerySource<Entry> {
		validateSkipTake('skip', n)
		return this.cloneWithOp({ kind: 'skip', n })
	}
	take(n: number): SyncQuerySource<Entry> {
		validateSkipTake('take', n)
		return this.cloneWithOp({ kind: 'take', n })
	}
	distinct(): SyncQuerySource<Entry> {
		return this.cloneWithOp({ kind: 'distinct' })
	}
	join<Inner, Key, Result>(
		inner: SyncQuerySource<Inner> | IterableRoot<Inner>,
		outerKey: (entry: Entry) => Key,
		innerKey: (inner: Inner) => Key,
		result: (outer: Entry, inner: Inner | null) => Result,
		mode: JoinKind = 'inner'
	): SyncQuerySource<Result> {
		const self = this
		function* joined(): Generator<Result> {
			const innerRows = toRows(inner)
			const index = new Map<string, Inner[]>()
			for (const row of innerRows) {
				const k = stableKey(innerKey(row))
				const g = index.get(k) ?? []
				g.push(row)
				index.set(k, g)
			}
			for (const o of self.execute()) {
				const ms = index.get(stableKey(outerKey(o))) ?? []
				if (ms.length > 0) {
					for (const m of ms) yield result(o, m)
				} else if (mode === 'left') yield result(o, null)
			}
		}
		return new DirectQuerySource<Result>(joined())
	}
	groupBy<Key extends LxValue, Result>(
		keySelector: (entry: Entry) => Key,
		resultSelector: (key: Key, entries: SyncQuerySource<Entry>) => Result,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Result> {
		const upstream = this.execute()
		function* grouped(): Generator<Result> {
			if (!comparer) {
				const groups = new Map<string, { key: Key; entries: Entry[] }>()
				for (const entry of upstream) {
					const key = keySelector(entry)
					const g = groups.get(stableKey(key)) ?? { key, entries: [] as Entry[] }
					g.entries.push(entry)
					groups.set(stableKey(key), g)
				}
				for (const { key, entries } of groups.values())
					yield resultSelector(key, new DirectQuerySource<Entry>(entries))
				return
			}
			const groups: { key: Key; entries: Entry[] }[] = []
			for (const entry of upstream) {
				const key = keySelector(entry)
				const g = groups.find((x) => (comparer as (a: Key, b: Key) => boolean)(x.key, key))
				if (g) g.entries.push(entry)
				else groups.push({ key, entries: [entry] })
			}
			for (const { key, entries } of groups)
				yield resultSelector(key, new DirectQuerySource<Entry>(entries))
		}
		return new DirectQuerySource<Result>(grouped())
	}
	aggregateBy<Key, Acc>(
		keySelector: (entry: Entry) => Key,
		seed: Acc,
		func: (acc: Acc, entry: Entry) => Acc,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<{ key: Key; value: Acc }> {
		if (!comparer) {
			const groups = new Map<string, { key: Key; acc: Acc }>()
			for (const row of this.execute()) {
				const key = keySelector(row)
				const h = stableKey(key)
				const g = groups.get(h)
				if (g) g.acc = func(g.acc, row)
				else groups.set(h, { key, acc: func(structuredCloneSafe(seed), row) })
			}
			return new DirectQuerySource<{ key: Key; value: Acc }>(
				[...groups.values()].map((g) => ({ key: g.key, value: g.acc }))
			)
		}
		const groups: { key: Key; acc: Acc }[] = []
		for (const row of this.execute()) {
			const key = keySelector(row)
			const g = groups.find((x) => (comparer as (a: Key, b: Key) => boolean)(x.key, key))
			if (g) g.acc = func(g.acc, row)
			else groups.push({ key, acc: func(structuredCloneSafe(seed), row) })
		}
		return new DirectQuerySource<{ key: Key; value: Acc }>(
			groups.map((g) => ({ key: g.key, value: g.acc }))
		)
	}
	defaultIfEmpty(dft?: Entry): SyncQuerySource<Entry> {
		return this.cloneWithOp({ kind: 'defaultIfEmpty', dft, hasDefault: dft !== undefined })
	}
	order(): SyncQuerySource<Entry> {
		return this.orderBy((x) => x as unknown as any)
	}
	orderDescending(): SyncQuerySource<Entry> {
		return this.orderByDescending((x) => x as unknown as any)
	}
	countBy<Key>(keySelector: (entry: Entry) => Key): SyncQuerySource<{ key: Key; count: number }> {
		return this.groupBy(keySelector as (entry: Entry) => LxValue, (key, g) => ({
			key: key as unknown as Key,
			count: g.count(),
		})) as unknown as SyncQuerySource<{ key: Key; count: number }>
	}
	toDictionary<Key, Element = Entry>(
		keySelector: (entry: Entry) => Key,
		elementSelector?: (entry: Entry) => Element
	): Map<Key, Element> {
		const out = new Map<Key, Element>()
		for (const row of this.execute())
			out.set(
				keySelector(row),
				(elementSelector ? elementSelector(row) : row) as unknown as Element
			)
		return out
	}
	toLookup<Key, Element = Entry>(
		keySelector: (entry: Entry) => Key,
		elementSelector?: (entry: Entry) => Element
	): Map<Key, Element[]> {
		const out = new Map<Key, Element[]>()
		for (const row of this.execute()) {
			const k = keySelector(row)
			const v = (elementSelector ? elementSelector(row) : row) as unknown as Element
			const g = out.get(k)
			if (g) g.push(v)
			else out.set(k, [v])
		}
		return out
	}
	toHashSet(): Set<Entry> {
		const seen = new Set<string>()
		const out = new Set<Entry>()
		for (const row of this.execute()) {
			const k = stableKey(row)
			if (seen.has(k)) continue
			seen.add(k)
			out.add(row)
		}
		return out
	}
	toList(): Entry[] {
		return this.toArray()
	}
	cast<Output>(fn: (entry: Entry) => Output): SyncQuerySource<Output> {
		return this.select(fn)
	}
	ofType<Output extends Entry>(guard: (entry: Entry) => entry is Output): SyncQuerySource<Output> {
		return this.where(guard as (entry: Entry) => boolean) as unknown as SyncQuerySource<Output>
	}
	average(selector?: (entry: Entry) => number): number {
		return this.avg(selector)
	}
	private rootLength(): number | null {
		if (this.ops.length > 0) return null
		if (Array.isArray(this.root)) return this.root.length
		if (typeof (this.root as Set<Entry>).size === 'number') return (this.root as Set<Entry>).size
		return null
	}
	count(predicate?: (entry: Entry) => boolean): number {
		if (!predicate) {
			const fast = this.rootLength()
			if (fast !== null) return fast
		}
		let total = 0
		for (const row of this.execute()) if (!predicate || predicate(row)) total++
		return total
	}
	longCount(predicate?: (entry: Entry) => boolean): number {
		return this.count(predicate)
	}
	sum(selector?: (entry: Entry) => number): number {
		let total = 0
		if (!selector) {
			for (const row of this.execute()) total += row as unknown as number
			return total
		}
		for (const row of this.execute()) total += selector(row)
		return total
	}
	avg(selector?: (entry: Entry) => number): number {
		let total = 0
		let n = 0
		if (!selector) {
			for (const row of this.execute()) {
				total += row as unknown as number
				n++
			}
			if (n === 0) throwEmpty('avg')
			return total / n
		}
		for (const row of this.execute()) {
			total += selector(row)
			n++
		}
		if (n === 0) throwEmpty('avg')
		return total / n
	}
	min(selector?: (entry: Entry) => number): number {
		let best: number | null = null
		if (!selector) {
			for (const row of this.execute()) {
				const v = row as unknown as number
				if (best === null || v < best) best = v
			}
			if (best === null) throwEmpty('min')
			return best
		}
		for (const row of this.execute()) {
			const v = selector(row)
			if (best === null || v < best) best = v
		}
		if (best === null) throwEmpty('min')
		return best
	}
	max(selector?: (entry: Entry) => number): number {
		let best: number | null = null
		if (!selector) {
			for (const row of this.execute()) {
				const v = row as unknown as number
				if (best === null || v > best) best = v
			}
			if (best === null) throwEmpty('max')
			return best
		}
		for (const row of this.execute()) {
			const v = selector(row)
			if (best === null || v > best) best = v
		}
		if (best === null) throwEmpty('max')
		return best
	}
	minBy<Key>(keySelector: (entry: Entry) => Key): Entry | null {
		let best: Entry | null = null
		let bestK: Key | null = null
		for (const row of this.execute()) {
			const k = keySelector(row)
			if (
				best === null ||
				(k as unknown as number | string) < (bestK as unknown as number | string)
			) {
				best = row
				bestK = k
			}
		}
		return best
	}
	maxBy<Key>(keySelector: (entry: Entry) => Key): Entry | null {
		let best: Entry | null = null
		let bestK: Key | null = null
		for (const row of this.execute()) {
			const k = keySelector(row)
			if (
				best === null ||
				(k as unknown as number | string) > (bestK as unknown as number | string)
			) {
				best = row
				bestK = k
			}
		}
		return best
	}
	aggregate<Acc>(
		seed: Acc,
		func: (acc: Acc, entry: Entry) => Acc,
		resultSelector?: (acc: Acc) => any
	): any {
		let acc = seed
		for (const row of this.execute()) acc = func(acc, row)
		return resultSelector ? resultSelector(acc) : acc
	}
}
function structuredCloneSafe<T>(v: T): T {
	if (v !== null && typeof v === 'object') return JSON.parse(JSON.stringify(v)) as T
	return v
}

export class MemQuerySource<Entry> implements QuerySource<Entry> {
	static from<Entry>(source: IterableRoot<Entry>): MemQuerySource<Entry> {
		assertIterableRoot(source as Iterable<Entry>, 'from')
		return new MemQuerySource(new DirectQuerySource(source as Iterable<Entry>))
	}
	private constructor(private directSource: SyncQuerySource<Entry>) {}
	/** The underlying sync pipeline, for provider introspection. */
	get syncSource(): SyncQuerySource<Entry> {
		return this.directSource
	}
	private wrap(next: SyncQuerySource<Entry>): MemQuerySource<Entry> {
		return new MemQuerySource(next)
	}
	where(p: (entry: Entry) => boolean): QuerySource<Entry> {
		return this.wrap(this.directSource.where(p))
	}
	whereIndexed(p: (entry: Entry, index: number) => boolean): QuerySource<Entry> {
		return this.wrap(this.directSource.whereIndexed(p))
	}
	select<Output>(s: (entry: Entry) => Output): QuerySource<Output> {
		return new MemQuerySource(this.directSource.select(s))
	}
	selectIndexed<Output>(s: (entry: Entry, index: number) => Output): QuerySource<Output> {
		return new MemQuerySource(this.directSource.selectIndexed(s))
	}
	toArray(): Promise<Entry[]> {
		return Promise.resolve(this.directSource.toArray())
	}
	async *[Symbol.asyncIterator](): AsyncGenerator<Entry, void, void> {
		for (const row of this.directSource.toArray()) yield row
	}
	first(p?: (entry: Entry) => boolean): Promise<Entry> {
		return Promise.resolve(this.directSource.first(p))
	}
	firstOrDefault(p?: ((entry: Entry) => boolean) | null, d?: Entry | null): Promise<Entry | null> {
		return Promise.resolve(this.directSource.firstOrDefault(p, d))
	}
	single(p?: (entry: Entry) => boolean): Promise<Entry> {
		return Promise.resolve(this.directSource.single(p))
	}
	singleOrDefault(p?: ((entry: Entry) => boolean) | null, d?: Entry | null): Promise<Entry | null> {
		return Promise.resolve(this.directSource.singleOrDefault(p, d))
	}
	last(p?: (entry: Entry) => boolean): Promise<Entry> {
		return Promise.resolve(this.directSource.last(p))
	}
	lastOrDefault(p?: ((entry: Entry) => boolean) | null, d?: Entry | null): Promise<Entry | null> {
		return Promise.resolve(this.directSource.lastOrDefault(p, d))
	}
	elementAt(i: number): Promise<Entry> {
		return Promise.resolve(this.directSource.elementAt(i))
	}
	elementAtOrDefault(i: number, d?: Entry | null): Promise<Entry | null> {
		return Promise.resolve(this.directSource.elementAtOrDefault(i, d))
	}
	any(p?: (entry: Entry) => boolean): Promise<boolean> {
		return Promise.resolve(this.directSource.any(p))
	}
	all(p: (entry: Entry) => boolean): Promise<boolean> {
		return Promise.resolve(this.directSource.all(p))
	}
	contains(v: Entry): Promise<boolean> {
		return Promise.resolve(this.directSource.contains(v))
	}
	sequenceEqual(o: QuerySource<Entry> | IterableRoot<Entry>): Promise<boolean> {
		// Async source: `toArray()` is a promise — but NOT a Node-22-generator-style
		// iterable with a native `toArray` (those aren't query sources; see `isSyncSource`).
		if (isAsyncSource(o))
			return ((o as QuerySource<Entry>).toArray() as Promise<Entry[]>).then((rows) =>
				this.directSource.sequenceEqual(rows)
			)
		// Sync query sources expose SyncQuerySource (direct `toArray()` rows).
		if (isSyncSource<Entry>(o)) return Promise.resolve(this.directSource.sequenceEqual(o.toArray()))
		return Promise.resolve(this.directSource.sequenceEqual(o as IterableRoot<Entry>))
	}
	concat(o: QuerySource<Entry> | IterableRoot<Entry>): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.concat(rows))
	}
	union(o: QuerySource<Entry> | IterableRoot<Entry>): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.union(rows))
	}
	unionBy<Key>(
		o: QuerySource<Entry> | IterableRoot<Entry>,
		k: (entry: Entry) => Key,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.unionBy(rows, k, c))
	}
	intersect(o: QuerySource<Entry> | IterableRoot<Entry>): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.intersect(rows))
	}
	intersectBy<Key>(
		o: QuerySource<Entry> | IterableRoot<Entry>,
		k: (entry: Entry) => Key,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.intersectBy(rows, k, c))
	}
	except(o: QuerySource<Entry> | IterableRoot<Entry>): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.except(rows))
	}
	exceptBy<Key>(
		o: QuerySource<Entry> | IterableRoot<Entry>,
		k: (entry: Entry) => Key,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.exceptBy(rows, k, c))
	}
	distinctBy<Key>(k: (entry: Entry) => Key, c?: (a: Key, b: Key) => boolean): QuerySource<Entry> {
		return this.wrap(this.directSource.distinctBy(k, c))
	}
	reverse(): QuerySource<Entry> {
		return this.wrap(this.directSource.reverse())
	}
	append(entry: Entry): QuerySource<Entry> {
		return this.wrap(this.directSource.append(entry))
	}
	prepend(entry: Entry): QuerySource<Entry> {
		return this.wrap(this.directSource.prepend(entry))
	}
	skipWhile(p: (entry: Entry) => boolean): QuerySource<Entry> {
		return this.wrap(this.directSource.skipWhile(p))
	}
	takeWhile(p: (entry: Entry) => boolean): QuerySource<Entry> {
		return this.wrap(this.directSource.takeWhile(p))
	}
	skipLast(n: number): QuerySource<Entry> {
		return this.wrap(this.directSource.skipLast(n))
	}
	takeLast(n: number): QuerySource<Entry> {
		return this.wrap(this.directSource.takeLast(n))
	}
	chunk(s: number): QuerySource<Entry[]> {
		return new MemQuerySource(this.directSource.chunk(s))
	}
	zip<Other, Result>(
		o: QuerySource<Other> | IterableRoot<Other>,
		s: (a: Entry, b: Other) => Result
	): QuerySource<Result> {
		// Sync sources (DirectQuerySource / MemQuerySource via `syncSource`); anything
		// else with a `toArray` fn that ISN'T a sync source is an async source — reject.
		// (Node 22 generators have a native `toArray` but no `where`: plain iterables.)
		if (isSyncSource(o)) {
			const maybeDirect = o as unknown as DirectQuerySource<Other>
			return new MemQuerySource((this.directSource as DirectQuerySource<Entry>).zip(maybeDirect, s))
		}
		const maybeSync = (o as unknown as { syncSource?: SyncQuerySource<Other> }).syncSource
		if (maybeSync) return new MemQuerySource((this.directSource as DirectQuerySource<Entry>).zip(maybeSync, s))
		if (isAsyncSource(o)) {
			throw new Error(
				'Array zip of an async QuerySource is not supported: pass Other[] or a SubQuerySource instead'
			)
		}
		return new MemQuerySource(
			(this.directSource as DirectQuerySource<Entry>).zip(o as IterableRoot<Other>, s)
		)
	}
	selectMany<Output>(
		s: (entry: Entry) => QuerySource<Output> | Output[] | Iterable<Output>
	): QuerySource<Output> {
		const mapped = (row: Entry): SyncQuerySource<Output> | Output[] | Iterable<Output> => {
			const r = s(row)
			// Sync sources (incl. DirectQuerySource) pass through; async sources with a
			// promise `toArray` reject. (Node 22 iterables with a native `toArray` but
			// no `where` are plain iterables, not sources.)
			if (isSyncSource<Output>(r)) return r
			if (
				r != null &&
				typeof (r as QuerySource<Output>).toArray === 'function' &&
				isAsyncSource<Output>(r)
			) {
				if ((r as unknown as { syncSource?: SyncQuerySource<Output> }).syncSource)
					return (r as unknown as { syncSource: SyncQuerySource<Output> }).syncSource
				throw new Error(
					'Array selectMany of an async QuerySource is not supported: pass Output[] or a SubQuerySource instead'
				)
			}
			return r as Output[] | Iterable<Output>
		}
		return new MemQuerySource(
			(this.directSource as DirectQuerySource<Entry>).selectMany(
				mapped as (entry: Entry) => SyncQuerySource<Output> | Output[] | Iterable<Output>
			)
		)
	}
	groupJoin<Inner, Key, Result>(
		inner: QuerySource<Inner> | IterableRoot<Inner>,
		ok: (entry: Entry) => Key,
		ik: (inner: Inner) => Key,
		r: (outer: Entry, group: SyncQuerySource<Inner>) => Result
	): QuerySource<Result> {
		// MemQuerySource inners passthrough via `syncSource`; DirectQuerySource IS sync;
		// async sources (promise toArray, not iterable w/ native toArray) reject.
		if (isSyncSource(inner))
			return new MemQuerySource(
				(this.directSource as DirectQuerySource<Entry>).groupJoin(
					inner as unknown as DirectQuerySource<Inner>,
					ok,
					ik,
					r
				)
			)
		const maybeSync = (inner as unknown as { syncSource?: SyncQuerySource<Inner> }).syncSource
		if (maybeSync)
			return new MemQuerySource(
				(this.directSource as DirectQuerySource<Entry>).groupJoin(maybeSync, ok, ik, r)
			)
		if (isAsyncSource(inner))
			throw new Error(
				'Array groupJoin of an async QuerySource is not supported: pass Inner[] or a SubQuerySource instead'
			)
		return new MemQuerySource(
			(this.directSource as DirectQuerySource<Entry>).groupJoin(inner as IterableRoot<Inner>, ok, ik, r)
		)
	}
	private fromOther(
		o: QuerySource<Entry> | IterableRoot<Entry>,
		f: (rows: SyncQuerySource<Entry> | IterableRoot<Entry>) => SyncQuerySource<Entry>
	): MemQuerySource<Entry> {
		// Sync passthrough: DirectQuerySource IS a SyncQuerySource, and MemQuerySource
		// exposes its pipeline via `syncSource`. (Checked first because Node 22+
		// generators natively have `toArray()` — see `isSyncSource`.)
		if ((o as unknown) instanceof DirectQuerySource) return this.wrap(f(o as unknown as DirectQuerySource<Entry>))
		const maybeSync = (o as unknown as { syncSource?: SyncQuerySource<Entry> }).syncSource
		if (maybeSync) return this.wrap(f(maybeSync))
		if (isSyncSource<Entry>(o)) return this.wrap(f(o))
		// Async source: promise `toArray` with no sync iterator. (Node 22 iterables
		// with a *native* `toArray` still have `Symbol.iterator` — plain iterables.)
		if (isAsyncSource<Entry>(o))
			throw new Error(
				'Array set operation over an async QuerySource is not supported: pass Entry[] or a SubQuerySource instead'
			)
		assertIterableRoot(o as Iterable<Entry>, 'set operation other')
		return this.wrap(f(o as IterableRoot<Entry>))
	}
	orderBy(s: (entry: Entry) => any): QuerySource<Entry> {
		return this.wrap(this.directSource.orderBy(s))
	}
	orderByDescending(s: (entry: Entry) => any): QuerySource<Entry> {
		return this.wrap(this.directSource.orderByDescending(s))
	}
	thenBy(s: (entry: Entry) => any): QuerySource<Entry> {
		return this.wrap(this.directSource.thenBy(s))
	}
	thenByDescending(s: (entry: Entry) => any): QuerySource<Entry> {
		return this.wrap(this.directSource.thenByDescending(s))
	}
	skip(n: number): QuerySource<Entry> {
		return this.wrap(this.directSource.skip(n))
	}
	take(n: number): QuerySource<Entry> {
		return this.wrap(this.directSource.take(n))
	}
	distinct(): QuerySource<Entry> {
		return this.wrap(this.directSource.distinct())
	}
	join<Inner, Key, Result>(
		inner: QuerySource<Inner> | IterableRoot<Inner>,
		ok: (entry: Entry) => Key,
		ik: (inner: Inner) => Key,
		r: (outer: Entry, inner: Inner | null) => Result,
		mode: JoinKind = 'inner'
	): QuerySource<Result> {
		if (isSyncSource(inner))
			return new MemQuerySource<Result>(
				(this.directSource as DirectQuerySource<Entry>).join(
					inner as unknown as DirectQuerySource<Inner>,
					ok,
					ik,
					r,
					mode
				)
			)
		const maybeSync = (inner as unknown as { syncSource?: SyncQuerySource<Inner> }).syncSource
		if (maybeSync)
			return new MemQuerySource<Result>(
				(this.directSource as DirectQuerySource<Entry>).join(maybeSync, ok, ik, r, mode)
			)
		if (isAsyncSource(inner))
			throw new Error(
				'Array join of an async QuerySource is not supported: pass Inner[] or a SubQuerySource instead'
			)
		return new MemQuerySource<Result>(
			(this.directSource as DirectQuerySource<Entry>).join(inner as IterableRoot<Inner>, ok, ik, r, mode)
		)
	}
	groupBy<Key extends LxValue, Result>(
		k: (entry: Entry) => Key,
		r: (key: Key, entries: SyncQuerySource<Entry>) => Result,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<Result> {
		return new MemQuerySource<Result>(this.directSource.groupBy(k, r, c))
	}
	aggregateBy<Key, Acc>(
		k: (entry: Entry) => Key,
		s: Acc,
		f: (acc: Acc, entry: Entry) => Acc,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<{ key: Key; value: Acc }> {
		return new MemQuerySource(this.directSource.aggregateBy(k, s, f, c))
	}
	defaultIfEmpty(dft?: Entry): QuerySource<Entry> {
		return this.wrap(this.directSource.defaultIfEmpty(dft))
	}
	order(): QuerySource<Entry> {
		return this.wrap(this.directSource.order())
	}
	orderDescending(): QuerySource<Entry> {
		return this.wrap(this.directSource.orderDescending())
	}
	countBy<Key>(keySelector: (entry: Entry) => Key): QuerySource<{ key: Key; count: number }> {
		return new MemQuerySource(this.directSource.countBy(keySelector))
	}
	async toDictionary<Key, Element = Entry>(
		keySelector: (entry: Entry) => Key,
		elementSelector?: (entry: Entry) => Element
	): Promise<Map<Key, Element>> {
		return Promise.resolve(this.directSource.toDictionary(keySelector, elementSelector))
	}
	async toLookup<Key, Element = Entry>(
		keySelector: (entry: Entry) => Key,
		elementSelector?: (entry: Entry) => Element
	): Promise<Map<Key, Element[]>> {
		return Promise.resolve(this.directSource.toLookup(keySelector, elementSelector))
	}
	async toHashSet(): Promise<Set<Entry>> {
		return Promise.resolve(this.directSource.toHashSet())
	}
	async toList(): Promise<Entry[]> {
		return this.toArray()
	}
	cast<Output>(fn: (entry: Entry) => Output): QuerySource<Output> {
		return new MemQuerySource(this.directSource.cast(fn))
	}
	ofType<Output extends Entry>(guard: (entry: Entry) => entry is Output): QuerySource<Output> {
		return new MemQuerySource(this.directSource.ofType(guard))
	}
	average(selector?: (entry: Entry) => number): Promise<number> {
		return this.avg(selector)
	}
	count(p?: (entry: Entry) => boolean): Promise<number> {
		return Promise.resolve(this.directSource.count(p))
	}
	longCount(p?: (entry: Entry) => boolean): Promise<number> {
		return Promise.resolve(this.directSource.longCount(p))
	}
	sum(s?: (entry: Entry) => number): Promise<number> {
		return Promise.resolve(this.directSource.sum(s))
	}
	avg(s?: (entry: Entry) => number): Promise<number> {
		return Promise.resolve(this.directSource.avg(s))
	}
	min(s?: (entry: Entry) => number): Promise<number> {
		return Promise.resolve(this.directSource.min(s))
	}
	max(s?: (entry: Entry) => number): Promise<number> {
		return Promise.resolve(this.directSource.max(s))
	}
	minBy<Key>(k: (entry: Entry) => Key): Promise<Entry | null> {
		return Promise.resolve(this.directSource.minBy(k))
	}
	maxBy<Key>(k: (entry: Entry) => Key): Promise<Entry | null> {
		return Promise.resolve(this.directSource.maxBy(k))
	}
	aggregate<Acc>(s: Acc, f: (acc: Acc, entry: Entry) => Acc, r?: (acc: Acc) => any): Promise<any> {
		return Promise.resolve(this.directSource.aggregate(s, f, r))
	}
}
/** Read-only in-memory source brand: `TRoot` may be any non-string `Iterable`. */
export type RoMemSource<Entry, TRoot extends Iterable<Entry> = Iterable<Entry>> = DirectQuerySource<Entry> & {
	readonly rootRef: TRoot
}
/** Read-write in-memory source brand: `TRoot` is a mutable container (`Entry[]`, `Set<Entry>`). */
export type RwMemSource<Entry, TRoot extends Iterable<Entry> = Entry[] | Set<Entry>> = DirectQuerySource<Entry> & {
	readonly rootRef: TRoot
}
/**
 * Root brand alias for the in-memory sync pipeline, letting CUD later
 * discriminate r-o (`RoMemSource`) vs r-w (`RwMemSource`) roots without
 * touching the pipeline today. Both are `DirectQuerySource` at runtime.
 */
export type MemSyncQuerySource<Entry, TRoot extends Iterable<Entry> = Iterable<Entry>> =
	DirectQuerySource<Entry> & { readonly rootRef: TRoot }
export class ArrayQueryProvider implements QueryProvider {
	private static readonly shared: ArrayQueryProvider = new ArrayQueryProvider()
	/** The process-wide in-memory provider (stateless — all queries are per-root pipelines). */
	static instance(): ArrayQueryProvider {
		return ArrayQueryProvider.shared
	}
	from<Entry>(source: IterableRoot<Entry>): QuerySource<Entry> {
		return MemQuerySource.from<Entry>(source)
	}
	range(start: number, count: number): QuerySource<number> {
		return range(start, count)
	}
	repeat<T>(value: T, count: number): QuerySource<T> {
		return repeat(value, count)
	}
	empty<T>(): QuerySource<T> {
		return empty<T>()
	}
}
export function from<Entry>(source: IterableRoot<Entry>): QuerySource<Entry> {
	return ArrayQueryProvider.instance().from(source)
}
function rangeIterable(start: number, count: number): Iterable<number> {
	return {
		*[Symbol.iterator](): Generator<number, void, void> {
			for (let i = 0; i < count; i++) yield start + i
		},
	}
}
function repeatIterable<T>(value: T, count: number): Iterable<T> {
	return {
		*[Symbol.iterator](): Generator<T, void, void> {
			for (let i = 0; i < count; i++) yield value
		},
	}
}
const emptyIterable: Iterable<never> = {
	*[Symbol.iterator](): Generator<never, void, void> {},
}
export function range(start: number, count: number): QuerySource<number> {
	if (!Number.isInteger(start) || !Number.isInteger(count) || count < 0)
		throw new Error(
			`range(start, count) requires integers with count >= 0, got ${start}, ${count}`
		)
	return MemQuerySource.from(rangeIterable(start, count))
}
export function repeat<T>(value: T, count: number): QuerySource<T> {
	if (!Number.isInteger(count) || count < 0)
		throw new Error(`repeat(value, count) requires count >= 0, got ${count}`)
	return MemQuerySource.from(repeatIterable(value, count))
}
export function empty<T>(): QuerySource<T> {
	return MemQuerySource.from<T>(emptyIterable as IterableRoot<T>)
}
