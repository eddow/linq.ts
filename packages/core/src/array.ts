import type { LxValue } from './lx-types'
import {
	type JoinKind,
	type Ordering,
	type QueryProvider,
	type QuerySource,
	type SubQuerySource,
	compareBy,
} from './query'

/** JSON with sorted keys: `{b:1,a:2}` and `{a:2,b:1}` hash identically. */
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

export type ArrayOp<Input> =
	| { kind: 'where'; predicate: (item: Input) => boolean }
	| { kind: 'order'; orders: Ordering<Input>[] }
	| { kind: 'skip'; n: number }
	| { kind: 'take'; n: number }
	| { kind: 'distinct' }

function validateSkipTake(name: 'skip' | 'take', n: number): void {
	if (!Number.isInteger(n) || n < 0) {
		throw new Error(`${name}(n) requires a non-negative integer, got ${n}`)
	}
}

function* whereStage<Input>(source: Iterable<Input>, predicate: (item: Input) => boolean): Generator<Input> {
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

function* distinctStage<Input extends object>(source: Iterable<Input>): Generator<Input> {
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

/**
 * Array-specific implementation of QuerySource.
 *
 * Deferred pull-based pipeline: chaining builds lazy generator stages over
 * the live root array reference (no work until a terminal pulls). Each op
 * applies exactly once in call order. Re-enumerable: terminals re-pull from
 * the root, so root mutations between materializations are visible.
 */
export class ArraySubQuerySource<Input extends object> implements SubQuerySource<Input> {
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
			}
		}
		return current
	}

	private rootLength(): number | null {
		if (this.ops.length > 0) {
			return null
		}
		if (Array.isArray(this.root)) {
			return this.root.length
		}
		return null
	}

	where(predicate: (item: Input) => boolean): SubQuerySource<Input> {
		return this.cloneWithOp({ kind: 'where', predicate })
	}

	select<Output extends object>(selector: (item: Input) => Output): SubQuerySource<Output> {
		const upstream = this.execute()
		function* mapped(): Generator<Output> {
			for (const row of upstream) {
				yield selector(row)
			}
		}
		return new ArraySubQuerySource<Output>(mapped())
	}

	toArray(): Input[] {
		return [...this.execute()]
	}

	first(): Input | null {
		for (const row of this.execute()) {
			return row
		}
		return null
	}

	orderBy(selector: (item: Input) => any): SubQuerySource<Input> {
		const kept = this.ops.filter((op) => op.kind !== 'order')
		return new ArraySubQuerySource<Input>(this.root, [...kept, { kind: 'order', orders: [{ selector, direction: 'asc' }] }])
	}

	orderByDescending(selector: (item: Input) => any): SubQuerySource<Input> {
		const kept = this.ops.filter((op) => op.kind !== 'order')
		return new ArraySubQuerySource<Input>(this.root, [...kept, { kind: 'order', orders: [{ selector, direction: 'desc' }] }])
	}

	thenBy(selector: (item: Input) => any): SubQuerySource<Input> {
		const last = this.ops[this.ops.length - 1]
		if (last?.kind === 'order') {
			const next: ArrayOp<Input> = { kind: 'order', orders: [...last.orders, { selector, direction: 'asc' }] }
			return new ArraySubQuerySource<Input>(this.root, [...this.ops.slice(0, -1), next])
		}
		return this.cloneWithOp({ kind: 'order', orders: [{ selector, direction: 'asc' }] })
	}

	thenByDescending(selector: (item: Input) => any): SubQuerySource<Input> {
		const last = this.ops[this.ops.length - 1]
		if (last?.kind === 'order') {
			const next: ArrayOp<Input> = { kind: 'order', orders: [...last.orders, { selector, direction: 'desc' }] }
			return new ArraySubQuerySource<Input>(this.root, [...this.ops.slice(0, -1), next])
		}
		return this.cloneWithOp({ kind: 'order', orders: [{ selector, direction: 'desc' }] })
	}

	skip(n: number): SubQuerySource<Input> {
		validateSkipTake('skip', n)
		return this.cloneWithOp({ kind: 'skip', n })
	}

	take(n: number): SubQuerySource<Input> {
		validateSkipTake('take', n)
		return this.cloneWithOp({ kind: 'take', n })
	}

	distinct(): SubQuerySource<Input> {
		return this.cloneWithOp({ kind: 'distinct' })
	}

	join<Inner extends object, Key, Result extends object>(
		inner: SubQuerySource<Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, inner: Inner | null) => Result,
		mode: JoinKind = 'inner'
	): SubQuerySource<Result> {
		const outer = this.execute()
		function* joined(): Generator<Result> {
			const innerRows = Array.isArray(inner) ? inner : inner.toArray()
			const index = new Map<string, Inner[]>()
			for (const row of innerRows) {
				const k = stableKey(innerKey(row))
				const group = index.get(k) ?? []
				group.push(row)
				index.set(k, group)
			}
			for (const o of outer) {
				const matches = index.get(stableKey(outerKey(o))) ?? []
				if (matches.length > 0) {
					for (const m of matches) {
						yield result(o, m)
					}
				} else if (mode === 'left') {
					yield result(o, null)
				}
			}
		}
		return new ArraySubQuerySource<Result>(joined())
	}

	groupBy<Key extends LxValue, Result extends object>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): SubQuerySource<Result> {
		const upstream = this.execute()
		function* grouped(): Generator<Result> {
			// Structural keys: `Map` uses SameValueZero, so two equal-valued
			// object keys would make two groups. Hash by stableKey instead.
			const groups = new Map<string, { key: Key; items: Input[] }>()
			for (const item of upstream) {
				const key = keySelector(item)
				const hash = stableKey(key)
				const group = groups.get(hash) ?? { key, items: [] }
				group.items.push(item)
				groups.set(hash, group)
			}
			for (const { key, items } of groups.values()) {
				yield resultSelector(key, new ArraySubQuerySource<Input>(items))
			}
		}
		return new ArraySubQuerySource<Result>(grouped())
	}

	defaultIfEmpty(defaultValue: Input): Input {
		for (const row of this.execute()) {
			return row
		}
		return defaultValue
	}

	count(predicate?: (item: Input) => boolean): number {
		if (!predicate) {
			const fast = this.rootLength()
			if (fast !== null) {
				return fast
			}
		}
		let total = 0
		for (const row of this.execute()) {
			if (!predicate || predicate(row)) {
				total++
			}
		}
		return total
	}

	sum(selector: (item: Input) => number): number {
		let total = 0
		for (const row of this.execute()) {
			total += selector(row)
		}
		return total
	}

	avg(selector: (item: Input) => number): number {
		let total = 0
		let n = 0
		for (const row of this.execute()) {
			total += selector(row)
			n++
		}
		if (n === 0) {
			return 0
		}
		return total / n
	}

	min(selector: (item: Input) => number): number {
		let best: number | null = null
		for (const row of this.execute()) {
			const v = selector(row)
			if (best === null || v < best) {
				best = v
			}
		}
		return best ?? 0
	}

	max(selector: (item: Input) => number): number {
		let best: number | null = null
		for (const row of this.execute()) {
			const v = selector(row)
			if (best === null || v > best) {
				best = v
			}
		}
		return best ?? 0
	}
}

export class ArrayQuerySource<Input extends object> implements QuerySource<Input> {
	static from<Input extends object>(source: Input[]): ArrayQuerySource<Input> {
		return new ArrayQuerySource(new ArraySubQuerySource(source))
	}
	private constructor(private directSource: SubQuerySource<Input>) {}

	private wrap(next: SubQuerySource<Input>): ArrayQuerySource<Input> {
		return new ArrayQuerySource(next)
	}

	where(predicate: (item: Input) => boolean): QuerySource<Input> {
		return this.wrap(this.directSource.where(predicate))
	}

	select<Output extends object>(selector: (item: Input) => Output): QuerySource<Output> {
		return new ArrayQuerySource(this.directSource.select(selector))
	}

	toArray(): Promise<Input[]> {
		return Promise.resolve(this.directSource.toArray())
	}

	first(): Promise<Input | null> {
		return Promise.resolve(this.directSource.first())
	}

	orderBy(selector: (item: Input) => any): QuerySource<Input> {
		return this.wrap(this.directSource.orderBy(selector))
	}

	orderByDescending(selector: (item: Input) => any): QuerySource<Input> {
		return this.wrap(this.directSource.orderByDescending(selector))
	}

	thenBy(selector: (item: Input) => any): QuerySource<Input> {
		return this.wrap(this.directSource.thenBy(selector))
	}

	thenByDescending(selector: (item: Input) => any): QuerySource<Input> {
		return this.wrap(this.directSource.thenByDescending(selector))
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

	join<Inner extends object, Key, Result extends object>(
		inner: QuerySource<Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, inner: Inner | null) => Result,
		mode: JoinKind = 'inner'
	): QuerySource<Result> {
		// Only in-memory inners join in-memory: a live async QuerySource
		// (e.g. Knex) has no sync rows to hash. Pass Inner[] or SubQuerySource.
		if (!Array.isArray(inner)) {
			throw new Error(
				'Array join of an async QuerySource is not supported: pass Inner[] or a SubQuerySource instead'
			)
		}
		const joined = (this.directSource as ArraySubQuerySource<Input>).join<Inner, Key, Result>(
			inner,
			outerKey,
			innerKey,
			result,
			mode
		)
		return new ArrayQuerySource<Result>(joined)
	}

	groupBy<Key extends LxValue, Result extends object>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): QuerySource<Result> {
		return new ArrayQuerySource<Result>(this.directSource.groupBy(keySelector, resultSelector))
	}

	defaultIfEmpty(defaultValue: Input): Promise<Input> {
		return Promise.resolve(this.directSource.defaultIfEmpty(defaultValue))
	}

	count(predicate?: (item: Input) => boolean): Promise<number> {
		return Promise.resolve(this.directSource.count(predicate))
	}
	sum(selector: (item: Input) => number): Promise<number> {
		return Promise.resolve(this.directSource.sum(selector))
	}
	avg(selector: (item: Input) => number): Promise<number> {
		return Promise.resolve(this.directSource.avg(selector))
	}
	min(selector: (item: Input) => number): Promise<number> {
		return Promise.resolve(this.directSource.min(selector))
	}
	max(selector: (item: Input) => number): Promise<number> {
		return Promise.resolve(this.directSource.max(selector))
	}
}

/**
 * Array-specific query provider
 */
export class ArrayQueryProvider implements QueryProvider {
	from<Input extends object>(source: Input[]): QuerySource<Input> {
		return ArrayQuerySource.from<Input>(source)
	}
}

/**
 * Helper function to create a query from an array
 */
export function from<Input extends object>(source: Input[]): QuerySource<Input> {
	return new ArrayQueryProvider().from(source)
}
