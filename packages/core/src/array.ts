import type { LxValue } from './lx-types'
import {
	compareBy,
	InvalidOperationException,
	type JoinKind,
	type Ordering,
	type QueryProvider,
	type QuerySource,
	type SyncQuerySource,
	stableKey,
	throwEmpty,
	throwMoreThanOne,
	throwOutOfRange,
	validateIndexArg,
} from './query'

export { stableKey } from './query'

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
 * Array-specific implementation of QuerySource.
 * Deferred pull-based pipeline: chaining builds lazy generator stages over
 * the live root array reference (no work until a terminal pulls).
 */
export class ArraySubQuerySource<Entry> implements SyncQuerySource<Entry> {
	constructor(
		private root: Iterable<Entry>,
		private ops: ArrayOp<Entry>[] = []
	) {}
	private cloneWithOp(op: ArrayOp<Entry>): ArraySubQuerySource<Entry> {
		return new ArraySubQuerySource<Entry>(this.root, [...this.ops, op])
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
	private materializeOthers(other: SyncQuerySource<Entry> | Entry[]): Entry[] {
		return Array.isArray(other) ? other : other.toArray()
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
		return new ArraySubQuerySource<Output>(mapped())
	}
	selectIndexed<Output>(
		selector: (entry: Entry, index: number) => Output
	): SyncQuerySource<Output> {
		return new ArraySubQuerySource<Output>(mapIndexedStage(this.execute(), selector))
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
	sequenceEqual(other: SyncQuerySource<Entry> | Entry[]): boolean {
		const a = [...this.execute()]
		const b = this.materializeOthers(other)
		if (a.length !== b.length) return false
		for (let i = 0; i < a.length; i++) if (stableKey(a[i]) !== stableKey(b[i])) return false
		return true
	}
	concat(other: SyncQuerySource<Entry> | Entry[]): SyncQuerySource<Entry> {
		return this.cloneWithOp({ kind: 'concatAfter', other: this.materializeOthers(other) })
	}
	union(other: SyncQuerySource<Entry> | Entry[]): SyncQuerySource<Entry> {
		const seen = new Set<string>()
		const out: Entry[] = []
		for (const row of [...this.execute(), ...this.materializeOthers(other)]) {
			const k = stableKey(row)
			if (!seen.has(k)) {
				seen.add(k)
				out.push(row)
			}
		}
		return new ArraySubQuerySource<Entry>(out)
	}
	unionBy<Key>(
		other: SyncQuerySource<Entry> | Entry[],
		keySelector: (entry: Entry) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Entry> {
		const eq = keyEquals(comparer)
		const seenKeys: Key[] = []
		const seenRows = new Set<string>()
		const out: Entry[] = []
		const push = (row: Entry) => {
			const k = keySelector(row)
			if (comparer ? seenKeys.some((s) => eq(s, k)) : seenRows.has(stableKey(k))) return
			if (comparer) seenKeys.push(k)
			else seenRows.add(stableKey(k))
			out.push(row)
		}
		for (const row of [...this.execute(), ...this.materializeOthers(other)]) push(row)
		return new ArraySubQuerySource<Entry>(out)
	}
	intersect(other: SyncQuerySource<Entry> | Entry[]): SyncQuerySource<Entry> {
		const b = new Set(this.materializeOthers(other).map(stableKey))
		const seen = new Set<string>()
		const out: Entry[] = []
		for (const row of this.execute()) {
			const k = stableKey(row)
			if (b.has(k) && !seen.has(k)) {
				seen.add(k)
				out.push(row)
			}
		}
		return new ArraySubQuerySource<Entry>(out)
	}
	intersectBy<Key>(
		other: SyncQuerySource<Entry> | Entry[],
		keySelector: (entry: Entry) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Entry> {
		const others = this.materializeOthers(other).map((r) => keySelector(r))
		const eq = keyEquals(comparer)
		const seenKeys: Key[] = []
		const seen = new Set<string>()
		const out: Entry[] = []
		for (const row of this.execute()) {
			const k = keySelector(row)
			const hit = comparer
				? others.some((o) => eq(o, k))
				: others.some((o) => stableKey(o) === stableKey(k))
			const dup = comparer ? seenKeys.some((sv) => eq(sv, k)) : seen.has(stableKey(k))
			if (hit && !dup) {
				if (comparer) seenKeys.push(k)
				else seen.add(stableKey(k))
				out.push(row)
			}
		}
		return new ArraySubQuerySource<Entry>(out)
	}
	except(other: SyncQuerySource<Entry> | Entry[]): SyncQuerySource<Entry> {
		const b = new Set(this.materializeOthers(other).map(stableKey))
		const seen = new Set<string>()
		const out: Entry[] = []
		for (const row of this.execute()) {
			const k = stableKey(row)
			if (!b.has(k) && !seen.has(k)) {
				seen.add(k)
				out.push(row)
			}
		}
		return new ArraySubQuerySource<Entry>(out)
	}
	exceptBy<Key>(
		other: SyncQuerySource<Entry> | Entry[],
		keySelector: (entry: Entry) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Entry> {
		const others = this.materializeOthers(other).map((r) => keySelector(r))
		const eq = keyEquals(comparer)
		const seenKeys: Key[] = []
		const seen = new Set<string>()
		const out: Entry[] = []
		for (const row of this.execute()) {
			const k = keySelector(row)
			const hit = comparer
				? others.some((o) => eq(o, k))
				: others.some((o) => stableKey(o) === stableKey(k))
			const dup = comparer ? seenKeys.some((sv) => eq(sv, k)) : seen.has(stableKey(k))
			if (!hit && !dup) {
				if (comparer) seenKeys.push(k)
				else seen.add(stableKey(k))
				out.push(row)
			}
		}
		return new ArraySubQuerySource<Entry>(out)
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
		return new ArraySubQuerySource<Entry[]>(out)
	}
	zip<Other, Result>(
		other: SyncQuerySource<Other> | Other[],
		selector: (a: Entry, b: Other) => Result
	): SyncQuerySource<Result> {
		const b = Array.isArray(other) ? other : other.toArray()
		const out: Result[] = []
		const it = this.execute()[Symbol.iterator]()
		for (const y of b) {
			const n = it.next()
			if (n.done) break
			out.push(selector(n.value, y))
		}
		return new ArraySubQuerySource<Result>(out)
	}
	selectMany<Output>(
		selector: (entry: Entry) => SyncQuerySource<Output> | Output[] | Iterable<Output>
	): SyncQuerySource<Output> {
		function* flat(self: ArraySubQuerySource<Entry>): Generator<Output> {
			for (const row of self.execute()) {
				const inner = selector(row)
				const it: Iterable<Output> =
					inner instanceof ArraySubQuerySource ? inner.toArray() : (inner as Iterable<Output>)
				yield* it
			}
		}
		return new ArraySubQuerySource<Output>(flat(this))
	}
	groupJoin<Inner, Key, Result>(
		inner: SyncQuerySource<Inner> | Inner[],
		outerKey: (entry: Entry) => Key,
		innerKey: (inner: Inner) => Key,
		result: (outer: Entry, group: SyncQuerySource<Inner>) => Result
	): SyncQuerySource<Result> {
		const innerRows = Array.isArray(inner) ? inner : inner.toArray()
		function* gen(self: ArraySubQuerySource<Entry>): Generator<Result> {
			const index = new Map<string, Inner[]>()
			for (const row of innerRows) {
				const k = stableKey(innerKey(row))
				const g = index.get(k) ?? []
				g.push(row)
				index.set(k, g)
			}
			for (const o of self.execute()) {
				const grp = index.get(stableKey(outerKey(o))) ?? []
				yield result(o, new ArraySubQuerySource<Inner>(grp))
			}
		}
		return new ArraySubQuerySource<Result>(gen(this))
	}
	orderBy(selector: (entry: Entry) => any): SyncQuerySource<Entry> {
		const kept = this.ops.filter((op) => op.kind !== 'order')
		return new ArraySubQuerySource<Entry>(this.root, [
			...kept,
			{ kind: 'order', orders: [{ selector, direction: 'asc' }] },
		])
	}
	orderByDescending(selector: (entry: Entry) => any): SyncQuerySource<Entry> {
		const kept = this.ops.filter((op) => op.kind !== 'order')
		return new ArraySubQuerySource<Entry>(this.root, [
			...kept,
			{ kind: 'order', orders: [{ selector, direction: 'desc' }] },
		])
	}
	thenBy(selector: (entry: Entry) => any): SyncQuerySource<Entry> {
		const last = this.ops[this.ops.length - 1]
		if (last?.kind === 'order')
			return new ArraySubQuerySource<Entry>(this.root, [
				...this.ops.slice(0, -1),
				{ kind: 'order', orders: [...last.orders, { selector, direction: 'asc' }] },
			])
		return this.cloneWithOp({ kind: 'order', orders: [{ selector, direction: 'asc' }] })
	}
	thenByDescending(selector: (entry: Entry) => any): SyncQuerySource<Entry> {
		const last = this.ops[this.ops.length - 1]
		if (last?.kind === 'order')
			return new ArraySubQuerySource<Entry>(this.root, [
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
		inner: SyncQuerySource<Inner> | Inner[],
		outerKey: (entry: Entry) => Key,
		innerKey: (inner: Inner) => Key,
		result: (outer: Entry, inner: Inner | null) => Result,
		mode: JoinKind = 'inner'
	): SyncQuerySource<Result> {
		const outer = this.execute()
		function* joined(): Generator<Result> {
			const innerRows = Array.isArray(inner) ? inner : inner.toArray()
			const index = new Map<string, Inner[]>()
			for (const row of innerRows) {
				const k = stableKey(innerKey(row))
				const g = index.get(k) ?? []
				g.push(row)
				index.set(k, g)
			}
			for (const o of outer) {
				const ms = index.get(stableKey(outerKey(o))) ?? []
				if (ms.length > 0) {
					for (const m of ms) yield result(o, m)
				} else if (mode === 'left') yield result(o, null)
			}
		}
		return new ArraySubQuerySource<Result>(joined())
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
					yield resultSelector(key, new ArraySubQuerySource<Entry>(entries))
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
				yield resultSelector(key, new ArraySubQuerySource<Entry>(entries))
		}
		return new ArraySubQuerySource<Result>(grouped())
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
			return new ArraySubQuerySource<{ key: Key; value: Acc }>(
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
		return new ArraySubQuerySource<{ key: Key; value: Acc }>(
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

export class ArrayQuerySource<Entry> implements QuerySource<Entry> {
	static from<Entry>(source: Entry[]): ArrayQuerySource<Entry> {
		return new ArrayQuerySource(new ArraySubQuerySource(source))
	}
	private constructor(private directSource: SyncQuerySource<Entry>) {}
	private wrap(next: SyncQuerySource<Entry>): ArrayQuerySource<Entry> {
		return new ArrayQuerySource(next)
	}
	where(p: (entry: Entry) => boolean): QuerySource<Entry> {
		return this.wrap(this.directSource.where(p))
	}
	whereIndexed(p: (entry: Entry, index: number) => boolean): QuerySource<Entry> {
		return this.wrap(this.directSource.whereIndexed(p))
	}
	select<Output>(s: (entry: Entry) => Output): QuerySource<Output> {
		return new ArrayQuerySource(this.directSource.select(s))
	}
	selectIndexed<Output>(s: (entry: Entry, index: number) => Output): QuerySource<Output> {
		return new ArrayQuerySource(this.directSource.selectIndexed(s))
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
	sequenceEqual(o: QuerySource<Entry> | Entry[]): Promise<boolean> {
		if (Array.isArray(o)) return Promise.resolve(this.directSource.sequenceEqual(o))
		return (o.toArray() as Promise<Entry[]>).then((rows) => this.directSource.sequenceEqual(rows))
	}
	concat(o: QuerySource<Entry> | Entry[]): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.concat(rows))
	}
	union(o: QuerySource<Entry> | Entry[]): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.union(rows))
	}
	unionBy<Key>(
		o: QuerySource<Entry> | Entry[],
		k: (entry: Entry) => Key,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.unionBy(rows, k, c))
	}
	intersect(o: QuerySource<Entry> | Entry[]): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.intersect(rows))
	}
	intersectBy<Key>(
		o: QuerySource<Entry> | Entry[],
		k: (entry: Entry) => Key,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.intersectBy(rows, k, c))
	}
	except(o: QuerySource<Entry> | Entry[]): QuerySource<Entry> {
		return this.fromOther(o, (rows) => this.directSource.except(rows))
	}
	exceptBy<Key>(
		o: QuerySource<Entry> | Entry[],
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
		return new ArrayQuerySource(this.directSource.chunk(s))
	}
	zip<Other, Result>(
		o: QuerySource<Other> | Other[],
		s: (a: Entry, b: Other) => Result
	): QuerySource<Result> {
		if (Array.isArray(o))
			return new ArrayQuerySource((this.directSource as ArraySubQuerySource<Entry>).zip(o, s))
		throw new Error(
			'Array zip of an async QuerySource is not supported: pass Other[] or a SubQuerySource instead'
		)
	}
	selectMany<Output>(
		s: (entry: Entry) => QuerySource<Output> | Output[] | Iterable<Output>
	): QuerySource<Output> {
		const mapped = (row: Entry): ArraySubQuerySource<Output> | Output[] | Iterable<Output> => {
			const r = s(row)
			if (r != null && typeof (r as QuerySource<Output>).toArray === 'function')
				throw new Error(
					'Array selectMany of an async QuerySource is not supported: pass Output[] or a SubQuerySource instead'
				)
			return r as ArraySubQuerySource<Output> | Output[] | Iterable<Output>
		}
		return new ArrayQuerySource(
			(this.directSource as ArraySubQuerySource<Entry>).selectMany(
				mapped as (entry: Entry) => SyncQuerySource<Output> | Output[] | Iterable<Output>
			)
		)
	}
	groupJoin<Inner, Key, Result>(
		inner: QuerySource<Inner> | Inner[],
		ok: (entry: Entry) => Key,
		ik: (inner: Inner) => Key,
		r: (outer: Entry, group: SyncQuerySource<Inner>) => Result
	): QuerySource<Result> {
		if (!Array.isArray(inner))
			throw new Error(
				'Array groupJoin of an async QuerySource is not supported: pass Inner[] or a SubQuerySource instead'
			)
		return new ArrayQuerySource(
			(this.directSource as ArraySubQuerySource<Entry>).groupJoin(inner, ok, ik, r)
		)
	}
	private fromOther(
		o: QuerySource<Entry> | Entry[],
		f: (rows: SyncQuerySource<Entry> | Entry[]) => SyncQuerySource<Entry>
	): ArrayQuerySource<Entry> {
		if (Array.isArray(o)) return this.wrap(f(o))
		if (o instanceof ArraySubQuerySource) return this.wrap(f(o))
		const maybeSync = o as unknown as { directSource?: SyncQuerySource<Entry> }
		if (maybeSync.directSource instanceof ArraySubQuerySource)
			return this.wrap(f(maybeSync.directSource))
		throw new Error(
			'Array set operation over an async QuerySource is not supported: pass Entry[] or a SubQuerySource instead'
		)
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
		inner: QuerySource<Inner> | Inner[],
		ok: (entry: Entry) => Key,
		ik: (inner: Inner) => Key,
		r: (outer: Entry, inner: Inner | null) => Result,
		mode: JoinKind = 'inner'
	): QuerySource<Result> {
		if (!Array.isArray(inner))
			throw new Error(
				'Array join of an async QuerySource is not supported: pass Inner[] or a SubQuerySource instead'
			)
		return new ArrayQuerySource<Result>(
			(this.directSource as ArraySubQuerySource<Entry>).join(inner, ok, ik, r, mode)
		)
	}
	groupBy<Key extends LxValue, Result>(
		k: (entry: Entry) => Key,
		r: (key: Key, entries: SyncQuerySource<Entry>) => Result,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<Result> {
		return new ArrayQuerySource<Result>(this.directSource.groupBy(k, r, c))
	}
	aggregateBy<Key, Acc>(
		k: (entry: Entry) => Key,
		s: Acc,
		f: (acc: Acc, entry: Entry) => Acc,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<{ key: Key; value: Acc }> {
		return new ArrayQuerySource(this.directSource.aggregateBy(k, s, f, c))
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
		return new ArrayQuerySource(this.directSource.countBy(keySelector))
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
		return new ArrayQuerySource(this.directSource.cast(fn))
	}
	ofType<Output extends Entry>(guard: (entry: Entry) => entry is Output): QuerySource<Output> {
		return new ArrayQuerySource(this.directSource.ofType(guard))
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
export class ArrayQueryProvider implements QueryProvider {
	from<Entry>(source: Entry[]): QuerySource<Entry> {
		return ArrayQuerySource.from<Entry>(source)
	}
	range(start: number, count: number): QuerySource<number> {
		if (!Number.isInteger(start) || !Number.isInteger(count) || count < 0)
			throw new Error(
				`range(start, count) requires integers with count >= 0, got ${start}, ${count}`
			)
		return ArrayQuerySource.from(Array.from({ length: count }, (_, i) => start + i))
	}
	repeat<T>(value: T, count: number): QuerySource<T> {
		if (!Number.isInteger(count) || count < 0)
			throw new Error(`repeat(value, count) requires count >= 0, got ${count}`)
		return ArrayQuerySource.from(Array.from({ length: count }, () => value))
	}
	empty<T>(): QuerySource<T> {
		return ArrayQuerySource.from<T>([])
	}
}
export function from<Entry>(source: Entry[]): QuerySource<Entry> {
	return new ArrayQueryProvider().from(source)
}
export function range(start: number, count: number): QuerySource<number> {
	return new ArrayQueryProvider().range(start, count)
}
export function repeat<T>(value: T, count: number): QuerySource<T> {
	return new ArrayQueryProvider().repeat(value, count)
}
export function empty<T>(): QuerySource<T> {
	return new ArrayQueryProvider().empty<T>()
}
