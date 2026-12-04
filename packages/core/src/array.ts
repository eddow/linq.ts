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

type ArrayOp<Input> =
	| { kind: 'where'; predicate: (item: Input) => boolean }
	| { kind: 'whereIndexed'; predicate: (item: Input, index: number) => boolean }
	| { kind: 'order'; orders: Ordering<Input>[] }
	| { kind: 'skip'; n: number }
	| { kind: 'take'; n: number }
	| { kind: 'distinct' }
	| { kind: 'distinctBy'; key: (item: Input) => unknown; comparer?: (a: any, b: any) => boolean }
	| { kind: 'skipWhile'; predicate: (item: Input) => boolean }
	| { kind: 'takeWhile'; predicate: (item: Input) => boolean }
	| { kind: 'reverse' }
	| { kind: 'append'; item: Input }
	| { kind: 'prepend'; item: Input }
	| { kind: 'skipLast'; n: number }
	| { kind: 'takeLast'; n: number }
	| { kind: 'concatAfter'; other: Iterable<Input> }
	| { kind: 'mapIndexed'; selector: (item: Input, index: number) => unknown }
	| { kind: 'defaultIfEmpty'; dft?: Input; hasDefault: boolean }

function validateSkipTake(name: 'skip' | 'take', n: number): void {
	if (!Number.isInteger(n) || n < 0) {
		throw new Error(`${name}(n) requires a non-negative integer, got ${n}`)
	}
}

function* whereStage<Input>(
	source: Iterable<Input>,
	predicate: (item: Input) => boolean
): Generator<Input> {
	for (const row of source) {
		if (predicate(row)) {
			yield row
		}
	}
}

function* skipStage<Input>(source: Iterable<Input>, n: number): Generator<Input> {
	let skipped = 0
	for (const row of source) {
		if (skipped < n) {
			skipped++
			continue
		}
		yield row
	}
}

function* takeStage<Input>(source: Iterable<Input>, n: number): Generator<Input> {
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

function* distinctStage<Input>(source: Iterable<Input>): Generator<Input> {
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

function* orderStage<Input>(source: Iterable<Input>, orders: Ordering<Input>[]): Generator<Input> {
	const buffered = [...source]
	buffered.sort((a, b) => compareBy(a, b, orders))
	yield* buffered
}

function* whereIndexedStage<Input>(
	source: Iterable<Input>,
	predicate: (item: Input, index: number) => boolean
): Generator<Input> {
	let i = 0
	for (const row of source) {
		if (predicate(row, i)) yield row
		i++
	}
}

function* mapIndexedStage<Input, Output>(
	source: Iterable<Input>,
	selector: (item: Input, index: number) => Output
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

function* distinctByStage<Input>(
	source: Iterable<Input>,
	key: (item: Input) => unknown,
	comparer?: (a: any, b: any) => boolean
): Generator<Input> {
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

function* defaultIfEmptyStage<Input>(
	source: Iterable<Input>,
	dft: Input | undefined,
	hasDefault: boolean
): Generator<Input> {
	let empty = true
	for (const row of source) {
		empty = false
		yield row
	}
	if (empty && hasDefault) yield dft as Input
}

function* skipWhileStage<Input>(
	source: Iterable<Input>,
	predicate: (item: Input) => boolean
): Generator<Input> {
	let skipping = true
	for (const row of source) {
		if (skipping && predicate(row)) continue
		skipping = false
		yield row
	}
}

function* takeWhileStage<Input>(
	source: Iterable<Input>,
	predicate: (item: Input) => boolean
): Generator<Input> {
	for (const row of source) {
		if (!predicate(row)) return
		yield row
	}
}

function* reverseStage<Input>(source: Iterable<Input>): Generator<Input> {
	const buf = [...source]
	for (let i = buf.length - 1; i >= 0; i--) yield buf[i]
}

function* skipLastStage<Input>(source: Iterable<Input>, n: number): Generator<Input> {
	if (n <= 0) {
		yield* source
		return
	}
	const buf: Input[] = []
	for (const row of source) {
		buf.push(row)
		if (buf.length > n) yield buf.shift() as Input
	}
}

function* takeLastStage<Input>(source: Iterable<Input>, n: number): Generator<Input> {
	if (n <= 0) return
	const buf: Input[] = []
	for (const row of source) {
		buf.push(row)
		if (buf.length > n) buf.shift()
	}
	yield* buf
}

function* concatStage<Input>(source: Iterable<Input>, other: Iterable<Input>): Generator<Input> {
	yield* source
	yield* other
}

/**
 * Array-specific implementation of QuerySource.
 * Deferred pull-based pipeline: chaining builds lazy generator stages over
 * the live root array reference (no work until a terminal pulls).
 */
export class ArraySubQuerySource<Input> implements SyncQuerySource<Input> {
	constructor(
		private root: Iterable<Input>,
		private ops: ArrayOp<Input>[] = []
	) {}
	private cloneWithOp(op: ArrayOp<Input>): ArraySubQuerySource<Input> {
		return new ArraySubQuerySource<Input>(this.root, [...this.ops, op])
	}
	private execute(): Iterable<Input> {
		let current: Iterable<Input> = this.root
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
					current = concatStage(upstream, [op.item])
					break
				case 'prepend':
					current = concatStage([op.item], upstream)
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
					current = mapIndexedStage(upstream, op.selector as (item: Input, index: number) => Input)
					break
			}
		}
		return current
	}
	private materializeOthers(other: SyncQuerySource<Input> | Input[]): Input[] {
		return Array.isArray(other) ? other : other.toArray()
	}
	where(predicate: (item: Input) => boolean): SyncQuerySource<Input> {
		return this.cloneWithOp({ kind: 'where', predicate })
	}
	whereIndexed(predicate: (item: Input, index: number) => boolean): SyncQuerySource<Input> {
		return this.cloneWithOp({ kind: 'whereIndexed', predicate })
	}
	select<Output>(selector: (item: Input) => Output): SyncQuerySource<Output> {
		const upstream = this.execute()
		function* mapped(): Generator<Output> {
			for (const row of upstream) yield selector(row)
		}
		return new ArraySubQuerySource<Output>(mapped())
	}
	selectIndexed<Output>(selector: (item: Input, index: number) => Output): SyncQuerySource<Output> {
		return new ArraySubQuerySource<Output>(mapIndexedStage(this.execute(), selector))
	}
	toArray(): Input[] {
		return [...this.execute()]
	}
	first(predicate?: (item: Input) => boolean): Input {
		const src = predicate ? whereStage(this.execute(), predicate) : this.execute()
		for (const row of src) return row
		return throwEmpty('first')
	}
	firstOrDefault(predicate?: ((item: Input) => boolean) | null, dft?: Input | null): Input | null {
		try {
			return typeof predicate === 'function' ? this.first(predicate) : this.first()
		} catch {
			return dft ?? null
		}
	}
	single(predicate?: (item: Input) => boolean): Input {
		const src = predicate ? whereStage(this.execute(), predicate) : this.execute()
		let found = false
		let val: Input = undefined as unknown as Input
		for (const row of src) {
			if (found) throwMoreThanOne('single')
			found = true
			val = row
		}
		if (!found) throwEmpty('single')
		return val
	}
	singleOrDefault(predicate?: ((item: Input) => boolean) | null, dft?: Input | null): Input | null {
		try {
			return typeof predicate === 'function' ? this.single(predicate) : this.single()
		} catch (e) {
			if (e instanceof InvalidOperationException && e.message.includes('more than one')) throw e
			return dft ?? null
		}
	}
	last(predicate?: (item: Input) => boolean): Input {
		const src = predicate ? whereStage(this.execute(), predicate) : this.execute()
		let found = false
		let val: Input = undefined as unknown as Input
		for (const row of src) {
			found = true
			val = row
		}
		if (!found) throwEmpty('last')
		return val
	}
	lastOrDefault(predicate?: ((item: Input) => boolean) | null, dft?: Input | null): Input | null {
		try {
			return typeof predicate === 'function' ? this.last(predicate) : this.last()
		} catch {
			return dft ?? null
		}
	}
	elementAt(index: number): Input {
		validateIndexArg('elementAt', index)
		let i = 0
		for (const row of this.execute()) {
			if (i === index) return row
			i++
		}
		return throwOutOfRange(index)
	}
	elementAtOrDefault(index: number, dft?: Input | null): Input | null {
		try {
			return this.elementAt(index)
		} catch {
			return dft ?? null
		}
	}
	any(predicate?: (item: Input) => boolean): boolean {
		for (const row of this.execute()) {
			if (!predicate || predicate(row)) return true
		}
		return false
	}
	all(predicate: (item: Input) => boolean): boolean {
		for (const row of this.execute()) {
			if (!predicate(row)) return false
		}
		return true
	}
	contains(value: Input): boolean {
		const k = stableKey(value)
		for (const row of this.execute()) {
			if (stableKey(row) === k) return true
		}
		return false
	}
	sequenceEqual(other: SyncQuerySource<Input> | Input[]): boolean {
		const a = [...this.execute()]
		const b = this.materializeOthers(other)
		if (a.length !== b.length) return false
		for (let i = 0; i < a.length; i++) if (stableKey(a[i]) !== stableKey(b[i])) return false
		return true
	}
	concat(other: SyncQuerySource<Input> | Input[]): SyncQuerySource<Input> {
		return this.cloneWithOp({ kind: 'concatAfter', other: this.materializeOthers(other) })
	}
	union(other: SyncQuerySource<Input> | Input[]): SyncQuerySource<Input> {
		const seen = new Set<string>()
		const out: Input[] = []
		for (const row of [...this.execute(), ...this.materializeOthers(other)]) {
			const k = stableKey(row)
			if (!seen.has(k)) {
				seen.add(k)
				out.push(row)
			}
		}
		return new ArraySubQuerySource<Input>(out)
	}
	unionBy<Key>(
		other: SyncQuerySource<Input> | Input[],
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Input> {
		const eq = keyEquals(comparer)
		const seenKeys: Key[] = []
		const seenRows = new Set<string>()
		const out: Input[] = []
		const push = (row: Input) => {
			const k = keySelector(row)
			if (comparer ? seenKeys.some((s) => eq(s, k)) : seenRows.has(stableKey(k))) return
			if (comparer) seenKeys.push(k)
			else seenRows.add(stableKey(k))
			out.push(row)
		}
		for (const row of [...this.execute(), ...this.materializeOthers(other)]) push(row)
		return new ArraySubQuerySource<Input>(out)
	}
	intersect(other: SyncQuerySource<Input> | Input[]): SyncQuerySource<Input> {
		const b = new Set(this.materializeOthers(other).map(stableKey))
		const seen = new Set<string>()
		const out: Input[] = []
		for (const row of this.execute()) {
			const k = stableKey(row)
			if (b.has(k) && !seen.has(k)) {
				seen.add(k)
				out.push(row)
			}
		}
		return new ArraySubQuerySource<Input>(out)
	}
	intersectBy<Key>(
		other: SyncQuerySource<Input> | Input[],
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Input> {
		const others = this.materializeOthers(other).map((r) => keySelector(r))
		const eq = keyEquals(comparer)
		const seenKeys: Key[] = []
		const seen = new Set<string>()
		const out: Input[] = []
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
		return new ArraySubQuerySource<Input>(out)
	}
	except(other: SyncQuerySource<Input> | Input[]): SyncQuerySource<Input> {
		const b = new Set(this.materializeOthers(other).map(stableKey))
		const seen = new Set<string>()
		const out: Input[] = []
		for (const row of this.execute()) {
			const k = stableKey(row)
			if (!b.has(k) && !seen.has(k)) {
				seen.add(k)
				out.push(row)
			}
		}
		return new ArraySubQuerySource<Input>(out)
	}
	exceptBy<Key>(
		other: SyncQuerySource<Input> | Input[],
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Input> {
		const others = this.materializeOthers(other).map((r) => keySelector(r))
		const eq = keyEquals(comparer)
		const seenKeys: Key[] = []
		const seen = new Set<string>()
		const out: Input[] = []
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
		return new ArraySubQuerySource<Input>(out)
	}
	distinctBy<Key>(
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Input> {
		return this.cloneWithOp({
			kind: 'distinctBy',
			key: keySelector as (item: Input) => unknown,
			comparer: comparer as ((a: any, b: any) => boolean) | undefined,
		})
	}
	reverse(): SyncQuerySource<Input> {
		return this.cloneWithOp({ kind: 'reverse' })
	}
	append(item: Input): SyncQuerySource<Input> {
		return this.cloneWithOp({ kind: 'append', item })
	}
	prepend(item: Input): SyncQuerySource<Input> {
		return this.cloneWithOp({ kind: 'prepend', item })
	}
	skipWhile(predicate: (item: Input) => boolean): SyncQuerySource<Input> {
		return this.cloneWithOp({ kind: 'skipWhile', predicate })
	}
	takeWhile(predicate: (item: Input) => boolean): SyncQuerySource<Input> {
		return this.cloneWithOp({ kind: 'takeWhile', predicate })
	}
	skipLast(n: number): SyncQuerySource<Input> {
		validateIndexArg('skipLast', n)
		return this.cloneWithOp({ kind: 'skipLast', n })
	}
	takeLast(n: number): SyncQuerySource<Input> {
		validateIndexArg('takeLast', n)
		return this.cloneWithOp({ kind: 'takeLast', n })
	}
	chunk(size: number): SyncQuerySource<Input[]> {
		if (!Number.isInteger(size) || size <= 0)
			throw new Error(`chunk(size) requires a positive integer, got ${size}`)
		const out: Input[][] = []
		let cur: Input[] = []
		for (const row of this.execute()) {
			cur.push(row)
			if (cur.length === size) {
				out.push(cur)
				cur = []
			}
		}
		if (cur.length > 0) out.push(cur)
		return new ArraySubQuerySource<Input[]>(out)
	}
	zip<Other, Result>(
		other: SyncQuerySource<Other> | Other[],
		selector: (a: Input, b: Other) => Result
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
		selector: (item: Input) => SyncQuerySource<Output> | Output[] | Iterable<Output>
	): SyncQuerySource<Output> {
		function* flat(self: ArraySubQuerySource<Input>): Generator<Output> {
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
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, group: SyncQuerySource<Inner>) => Result
	): SyncQuerySource<Result> {
		const innerRows = Array.isArray(inner) ? inner : inner.toArray()
		function* gen(self: ArraySubQuerySource<Input>): Generator<Result> {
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
	orderBy(selector: (item: Input) => any): SyncQuerySource<Input> {
		const kept = this.ops.filter((op) => op.kind !== 'order')
		return new ArraySubQuerySource<Input>(this.root, [
			...kept,
			{ kind: 'order', orders: [{ selector, direction: 'asc' }] },
		])
	}
	orderByDescending(selector: (item: Input) => any): SyncQuerySource<Input> {
		const kept = this.ops.filter((op) => op.kind !== 'order')
		return new ArraySubQuerySource<Input>(this.root, [
			...kept,
			{ kind: 'order', orders: [{ selector, direction: 'desc' }] },
		])
	}
	thenBy(selector: (item: Input) => any): SyncQuerySource<Input> {
		const last = this.ops[this.ops.length - 1]
		if (last?.kind === 'order')
			return new ArraySubQuerySource<Input>(this.root, [
				...this.ops.slice(0, -1),
				{ kind: 'order', orders: [...last.orders, { selector, direction: 'asc' }] },
			])
		return this.cloneWithOp({ kind: 'order', orders: [{ selector, direction: 'asc' }] })
	}
	thenByDescending(selector: (item: Input) => any): SyncQuerySource<Input> {
		const last = this.ops[this.ops.length - 1]
		if (last?.kind === 'order')
			return new ArraySubQuerySource<Input>(this.root, [
				...this.ops.slice(0, -1),
				{ kind: 'order', orders: [...last.orders, { selector, direction: 'desc' }] },
			])
		return this.cloneWithOp({ kind: 'order', orders: [{ selector, direction: 'desc' }] })
	}
	skip(n: number): SyncQuerySource<Input> {
		validateSkipTake('skip', n)
		return this.cloneWithOp({ kind: 'skip', n })
	}
	take(n: number): SyncQuerySource<Input> {
		validateSkipTake('take', n)
		return this.cloneWithOp({ kind: 'take', n })
	}
	distinct(): SyncQuerySource<Input> {
		return this.cloneWithOp({ kind: 'distinct' })
	}
	join<Inner, Key, Result>(
		inner: SyncQuerySource<Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, inner: Inner | null) => Result,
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
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SyncQuerySource<Input>) => Result,
		comparer?: (a: Key, b: Key) => boolean
	): SyncQuerySource<Result> {
		const upstream = this.execute()
		function* grouped(): Generator<Result> {
			if (!comparer) {
				const groups = new Map<string, { key: Key; items: Input[] }>()
				for (const item of upstream) {
					const key = keySelector(item)
					const g = groups.get(stableKey(key)) ?? { key, items: [] as Input[] }
					g.items.push(item)
					groups.set(stableKey(key), g)
				}
				for (const { key, items } of groups.values())
					yield resultSelector(key, new ArraySubQuerySource<Input>(items))
				return
			}
			const groups: { key: Key; items: Input[] }[] = []
			for (const item of upstream) {
				const key = keySelector(item)
				const g = groups.find((x) => (comparer as (a: Key, b: Key) => boolean)(x.key, key))
				if (g) g.items.push(item)
				else groups.push({ key, items: [item] })
			}
			for (const { key, items } of groups)
				yield resultSelector(key, new ArraySubQuerySource<Input>(items))
		}
		return new ArraySubQuerySource<Result>(grouped())
	}
	aggregateBy<Key, Acc>(
		keySelector: (item: Input) => Key,
		seed: Acc,
		func: (acc: Acc, item: Input) => Acc,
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
	defaultIfEmpty(dft?: Input): SyncQuerySource<Input> {
		return this.cloneWithOp({ kind: 'defaultIfEmpty', dft, hasDefault: dft !== undefined })
	}
	order(): SyncQuerySource<Input> {
		return this.orderBy((x) => x as unknown as any)
	}
	orderDescending(): SyncQuerySource<Input> {
		return this.orderByDescending((x) => x as unknown as any)
	}
	countBy<Key>(keySelector: (item: Input) => Key): SyncQuerySource<{ key: Key; count: number }> {
		return this.groupBy(keySelector as (item: Input) => LxValue, (key, g) => ({
			key: key as unknown as Key,
			count: g.count(),
		})) as unknown as SyncQuerySource<{ key: Key; count: number }>
	}
	toDictionary<Key, Element = Input>(
		keySelector: (item: Input) => Key,
		elementSelector?: (item: Input) => Element
	): Map<Key, Element> {
		const out = new Map<Key, Element>()
		for (const row of this.execute())
			out.set(
				keySelector(row),
				(elementSelector ? elementSelector(row) : row) as unknown as Element
			)
		return out
	}
	toLookup<Key, Element = Input>(
		keySelector: (item: Input) => Key,
		elementSelector?: (item: Input) => Element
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
	toHashSet(): Set<Input> {
		const seen = new Set<string>()
		const out = new Set<Input>()
		for (const row of this.execute()) {
			const k = stableKey(row)
			if (seen.has(k)) continue
			seen.add(k)
			out.add(row)
		}
		return out
	}
	toList(): Input[] {
		return this.toArray()
	}
	cast<Output>(fn: (item: Input) => Output): SyncQuerySource<Output> {
		return this.select(fn)
	}
	ofType<Output extends Input>(guard: (item: Input) => item is Output): SyncQuerySource<Output> {
		return this.where(guard as (item: Input) => boolean) as unknown as SyncQuerySource<Output>
	}
	average(selector?: (item: Input) => number): number {
		return this.avg(selector)
	}
	private rootLength(): number | null {
		if (this.ops.length > 0) return null
		if (Array.isArray(this.root)) return this.root.length
		return null
	}
	count(predicate?: (item: Input) => boolean): number {
		if (!predicate) {
			const fast = this.rootLength()
			if (fast !== null) return fast
		}
		let total = 0
		for (const row of this.execute()) if (!predicate || predicate(row)) total++
		return total
	}
	longCount(predicate?: (item: Input) => boolean): number {
		return this.count(predicate)
	}
	sum(selector?: (item: Input) => number): number {
		let total = 0
		if (!selector) {
			for (const row of this.execute()) total += row as unknown as number
			return total
		}
		for (const row of this.execute()) total += selector(row)
		return total
	}
	avg(selector?: (item: Input) => number): number {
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
	min(selector?: (item: Input) => number): number {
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
	max(selector?: (item: Input) => number): number {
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
	minBy<Key>(keySelector: (item: Input) => Key): Input | null {
		let best: Input | null = null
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
	maxBy<Key>(keySelector: (item: Input) => Key): Input | null {
		let best: Input | null = null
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
		func: (acc: Acc, item: Input) => Acc,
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

export class ArrayQuerySource<Input> implements QuerySource<Input> {
	static from<Input>(source: Input[]): ArrayQuerySource<Input> {
		return new ArrayQuerySource(new ArraySubQuerySource(source))
	}
	private constructor(private directSource: SyncQuerySource<Input>) {}
	private wrap(next: SyncQuerySource<Input>): ArrayQuerySource<Input> {
		return new ArrayQuerySource(next)
	}
	where(p: (item: Input) => boolean): QuerySource<Input> {
		return this.wrap(this.directSource.where(p))
	}
	whereIndexed(p: (item: Input, index: number) => boolean): QuerySource<Input> {
		return this.wrap(this.directSource.whereIndexed(p))
	}
	select<Output>(s: (item: Input) => Output): QuerySource<Output> {
		return new ArrayQuerySource(this.directSource.select(s))
	}
	selectIndexed<Output>(s: (item: Input, index: number) => Output): QuerySource<Output> {
		return new ArrayQuerySource(this.directSource.selectIndexed(s))
	}
	toArray(): Promise<Input[]> {
		return Promise.resolve(this.directSource.toArray())
	}
	async *[Symbol.asyncIterator](): AsyncGenerator<Input, void, void> {
		for (const row of this.directSource.toArray()) yield row
	}
	first(p?: (item: Input) => boolean): Promise<Input> {
		return Promise.resolve(this.directSource.first(p))
	}
	firstOrDefault(p?: ((item: Input) => boolean) | null, d?: Input | null): Promise<Input | null> {
		return Promise.resolve(this.directSource.firstOrDefault(p, d))
	}
	single(p?: (item: Input) => boolean): Promise<Input> {
		return Promise.resolve(this.directSource.single(p))
	}
	singleOrDefault(p?: ((item: Input) => boolean) | null, d?: Input | null): Promise<Input | null> {
		return Promise.resolve(this.directSource.singleOrDefault(p, d))
	}
	last(p?: (item: Input) => boolean): Promise<Input> {
		return Promise.resolve(this.directSource.last(p))
	}
	lastOrDefault(p?: ((item: Input) => boolean) | null, d?: Input | null): Promise<Input | null> {
		return Promise.resolve(this.directSource.lastOrDefault(p, d))
	}
	elementAt(i: number): Promise<Input> {
		return Promise.resolve(this.directSource.elementAt(i))
	}
	elementAtOrDefault(i: number, d?: Input | null): Promise<Input | null> {
		return Promise.resolve(this.directSource.elementAtOrDefault(i, d))
	}
	any(p?: (item: Input) => boolean): Promise<boolean> {
		return Promise.resolve(this.directSource.any(p))
	}
	all(p: (item: Input) => boolean): Promise<boolean> {
		return Promise.resolve(this.directSource.all(p))
	}
	contains(v: Input): Promise<boolean> {
		return Promise.resolve(this.directSource.contains(v))
	}
	sequenceEqual(o: QuerySource<Input> | Input[]): Promise<boolean> {
		if (Array.isArray(o)) return Promise.resolve(this.directSource.sequenceEqual(o))
		return (o.toArray() as Promise<Input[]>).then((rows) => this.directSource.sequenceEqual(rows))
	}
	concat(o: QuerySource<Input> | Input[]): QuerySource<Input> {
		return this.fromOther(o, (rows) => this.directSource.concat(rows))
	}
	union(o: QuerySource<Input> | Input[]): QuerySource<Input> {
		return this.fromOther(o, (rows) => this.directSource.union(rows))
	}
	unionBy<Key>(
		o: QuerySource<Input> | Input[],
		k: (item: Input) => Key,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<Input> {
		return this.fromOther(o, (rows) => this.directSource.unionBy(rows, k, c))
	}
	intersect(o: QuerySource<Input> | Input[]): QuerySource<Input> {
		return this.fromOther(o, (rows) => this.directSource.intersect(rows))
	}
	intersectBy<Key>(
		o: QuerySource<Input> | Input[],
		k: (item: Input) => Key,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<Input> {
		return this.fromOther(o, (rows) => this.directSource.intersectBy(rows, k, c))
	}
	except(o: QuerySource<Input> | Input[]): QuerySource<Input> {
		return this.fromOther(o, (rows) => this.directSource.except(rows))
	}
	exceptBy<Key>(
		o: QuerySource<Input> | Input[],
		k: (item: Input) => Key,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<Input> {
		return this.fromOther(o, (rows) => this.directSource.exceptBy(rows, k, c))
	}
	distinctBy<Key>(k: (item: Input) => Key, c?: (a: Key, b: Key) => boolean): QuerySource<Input> {
		return this.wrap(this.directSource.distinctBy(k, c))
	}
	reverse(): QuerySource<Input> {
		return this.wrap(this.directSource.reverse())
	}
	append(i: Input): QuerySource<Input> {
		return this.wrap(this.directSource.append(i))
	}
	prepend(i: Input): QuerySource<Input> {
		return this.wrap(this.directSource.prepend(i))
	}
	skipWhile(p: (item: Input) => boolean): QuerySource<Input> {
		return this.wrap(this.directSource.skipWhile(p))
	}
	takeWhile(p: (item: Input) => boolean): QuerySource<Input> {
		return this.wrap(this.directSource.takeWhile(p))
	}
	skipLast(n: number): QuerySource<Input> {
		return this.wrap(this.directSource.skipLast(n))
	}
	takeLast(n: number): QuerySource<Input> {
		return this.wrap(this.directSource.takeLast(n))
	}
	chunk(s: number): QuerySource<Input[]> {
		return new ArrayQuerySource(this.directSource.chunk(s))
	}
	zip<Other, Result>(
		o: QuerySource<Other> | Other[],
		s: (a: Input, b: Other) => Result
	): QuerySource<Result> {
		if (Array.isArray(o))
			return new ArrayQuerySource((this.directSource as ArraySubQuerySource<Input>).zip(o, s))
		throw new Error(
			'Array zip of an async QuerySource is not supported: pass Other[] or a SubQuerySource instead'
		)
	}
	selectMany<Output>(
		s: (item: Input) => QuerySource<Output> | Output[] | Iterable<Output>
	): QuerySource<Output> {
		const mapped = (row: Input): ArraySubQuerySource<Output> | Output[] | Iterable<Output> => {
			const r = s(row)
			if (r != null && typeof (r as QuerySource<Output>).toArray === 'function')
				throw new Error(
					'Array selectMany of an async QuerySource is not supported: pass Output[] or a SubQuerySource instead'
				)
			return r as ArraySubQuerySource<Output> | Output[] | Iterable<Output>
		}
		return new ArrayQuerySource(
			(this.directSource as ArraySubQuerySource<Input>).selectMany(
				mapped as (item: Input) => SyncQuerySource<Output> | Output[] | Iterable<Output>
			)
		)
	}
	groupJoin<Inner, Key, Result>(
		inner: QuerySource<Inner> | Inner[],
		ok: (item: Input) => Key,
		ik: (item: Inner) => Key,
		r: (outer: Input, group: SyncQuerySource<Inner>) => Result
	): QuerySource<Result> {
		if (!Array.isArray(inner))
			throw new Error(
				'Array groupJoin of an async QuerySource is not supported: pass Inner[] or a SubQuerySource instead'
			)
		return new ArrayQuerySource(
			(this.directSource as ArraySubQuerySource<Input>).groupJoin(inner, ok, ik, r)
		)
	}
	private fromOther(
		o: QuerySource<Input> | Input[],
		f: (rows: SyncQuerySource<Input> | Input[]) => SyncQuerySource<Input>
	): ArrayQuerySource<Input> {
		if (Array.isArray(o)) return this.wrap(f(o))
		if (o instanceof ArraySubQuerySource) return this.wrap(f(o))
		const maybeSync = o as unknown as { directSource?: SyncQuerySource<Input> }
		if (maybeSync.directSource instanceof ArraySubQuerySource)
			return this.wrap(f(maybeSync.directSource))
		throw new Error(
			'Array set operation over an async QuerySource is not supported: pass Input[] or a SubQuerySource instead'
		)
	}
	orderBy(s: (item: Input) => any): QuerySource<Input> {
		return this.wrap(this.directSource.orderBy(s))
	}
	orderByDescending(s: (item: Input) => any): QuerySource<Input> {
		return this.wrap(this.directSource.orderByDescending(s))
	}
	thenBy(s: (item: Input) => any): QuerySource<Input> {
		return this.wrap(this.directSource.thenBy(s))
	}
	thenByDescending(s: (item: Input) => any): QuerySource<Input> {
		return this.wrap(this.directSource.thenByDescending(s))
	}
	skip(n: number): QuerySource<Input> {
		return this.wrap(this.directSource.skip(n))
	}
	take(n: number): QuerySource<Input> {
		return this.wrap(this.directSource.take(n))
	}
	distinct(): QuerySource<Input> {
		return this.wrap(this.directSource.distinct())
	}
	join<Inner, Key, Result>(
		inner: QuerySource<Inner> | Inner[],
		ok: (item: Input) => Key,
		ik: (item: Inner) => Key,
		r: (outer: Input, inner: Inner | null) => Result,
		mode: JoinKind = 'inner'
	): QuerySource<Result> {
		if (!Array.isArray(inner))
			throw new Error(
				'Array join of an async QuerySource is not supported: pass Inner[] or a SubQuerySource instead'
			)
		return new ArrayQuerySource<Result>(
			(this.directSource as ArraySubQuerySource<Input>).join(inner, ok, ik, r, mode)
		)
	}
	groupBy<Key extends LxValue, Result>(
		k: (item: Input) => Key,
		r: (key: Key, items: SyncQuerySource<Input>) => Result,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<Result> {
		return new ArrayQuerySource<Result>(this.directSource.groupBy(k, r, c))
	}
	aggregateBy<Key, Acc>(
		k: (item: Input) => Key,
		s: Acc,
		f: (acc: Acc, item: Input) => Acc,
		c?: (a: Key, b: Key) => boolean
	): QuerySource<{ key: Key; value: Acc }> {
		return new ArrayQuerySource(this.directSource.aggregateBy(k, s, f, c))
	}
	defaultIfEmpty(dft?: Input): QuerySource<Input> {
		return this.wrap(this.directSource.defaultIfEmpty(dft))
	}
	order(): QuerySource<Input> {
		return this.wrap(this.directSource.order())
	}
	orderDescending(): QuerySource<Input> {
		return this.wrap(this.directSource.orderDescending())
	}
	countBy<Key>(keySelector: (item: Input) => Key): QuerySource<{ key: Key; count: number }> {
		return new ArrayQuerySource(this.directSource.countBy(keySelector))
	}
	async toDictionary<Key, Element = Input>(
		keySelector: (item: Input) => Key,
		elementSelector?: (item: Input) => Element
	): Promise<Map<Key, Element>> {
		return Promise.resolve(this.directSource.toDictionary(keySelector, elementSelector))
	}
	async toLookup<Key, Element = Input>(
		keySelector: (item: Input) => Key,
		elementSelector?: (item: Input) => Element
	): Promise<Map<Key, Element[]>> {
		return Promise.resolve(this.directSource.toLookup(keySelector, elementSelector))
	}
	async toHashSet(): Promise<Set<Input>> {
		return Promise.resolve(this.directSource.toHashSet())
	}
	async toList(): Promise<Input[]> {
		return this.toArray()
	}
	cast<Output>(fn: (item: Input) => Output): QuerySource<Output> {
		return new ArrayQuerySource(this.directSource.cast(fn))
	}
	ofType<Output extends Input>(guard: (item: Input) => item is Output): QuerySource<Output> {
		return new ArrayQuerySource(this.directSource.ofType(guard))
	}
	average(selector?: (item: Input) => number): Promise<number> {
		return this.avg(selector)
	}
	count(p?: (item: Input) => boolean): Promise<number> {
		return Promise.resolve(this.directSource.count(p))
	}
	longCount(p?: (item: Input) => boolean): Promise<number> {
		return Promise.resolve(this.directSource.longCount(p))
	}
	sum(s?: (item: Input) => number): Promise<number> {
		return Promise.resolve(this.directSource.sum(s))
	}
	avg(s?: (item: Input) => number): Promise<number> {
		return Promise.resolve(this.directSource.avg(s))
	}
	min(s?: (item: Input) => number): Promise<number> {
		return Promise.resolve(this.directSource.min(s))
	}
	max(s?: (item: Input) => number): Promise<number> {
		return Promise.resolve(this.directSource.max(s))
	}
	minBy<Key>(k: (item: Input) => Key): Promise<Input | null> {
		return Promise.resolve(this.directSource.minBy(k))
	}
	maxBy<Key>(k: (item: Input) => Key): Promise<Input | null> {
		return Promise.resolve(this.directSource.maxBy(k))
	}
	aggregate<Acc>(s: Acc, f: (acc: Acc, item: Input) => Acc, r?: (acc: Acc) => any): Promise<any> {
		return Promise.resolve(this.directSource.aggregate(s, f, r))
	}
}
export class ArrayQueryProvider implements QueryProvider {
	from<Input>(source: Input[]): QuerySource<Input> {
		return ArrayQuerySource.from<Input>(source)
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
export function from<Input>(source: Input[]): QuerySource<Input> {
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
