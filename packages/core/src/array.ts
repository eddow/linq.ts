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

/**
 * Array-specific implementation of QuerySource
 */
export class ArraySubQuerySource<Input extends object> implements SubQuerySource<Input> {
	constructor(
		private source: Input[],
		private orders: Ordering<Input>[] = [],
		private skipCount = 0,
		private takeCount: number | null = null,
		private distinctFlag = false
	) {}

	private cloneWith(patch: {
		source?: Input[]
		orders?: Ordering<Input>[]
		skipCount?: number
		takeCount?: number | null
		distinctFlag?: boolean
	}): ArraySubQuerySource<Input> {
		return new ArraySubQuerySource<Input>(
			patch.source ?? this.source,
			patch.orders ?? [...this.orders],
			patch.skipCount ?? this.skipCount,
			patch.takeCount ?? this.takeCount,
			patch.distinctFlag ?? this.distinctFlag
		)
	}

	/** Apply ordering → skip → take → distinct, in that fixed order. */
	private pipeline(rows: Input[]): Input[] {
		let out = rows
		if (this.orders.length > 0) {
			out = [...out].sort((a, b) => compareBy(a, b, this.orders))
		}
		if (this.skipCount > 0) {
			out = out.slice(this.skipCount)
		}
		if (this.takeCount !== null) {
			out = out.slice(0, this.takeCount)
		}
		if (this.distinctFlag) {
			const seen = new Set<string>()
			out = out.filter((row) => {
				const k = stableKey(row)
				if (seen.has(k)) {
					return false
				}
				seen.add(k)
				return true
			})
		}
		return out
	}

	/** Rows with the pending pipeline applied; the base for where/select. */
	private realized(): Input[] {
		return this.pipeline(this.source)
	}

	where(predicate: (item: Input) => boolean): SubQuerySource<Input> {
		return this.cloneWith({ source: this.realized().filter(predicate) })
	}

	select<Output extends object>(selector: (item: Input) => Output): SubQuerySource<Output> {
		return new ArraySubQuerySource<Output>(this.realized().map(selector))
	}

	toArray(): Input[] {
		return this.realized()
	}

	first(): Input | null {
		return this.realized()[0] || null
	}

	orderBy(selector: (item: Input) => any): SubQuerySource<Input> {
		return this.cloneWith({ orders: [{ selector, direction: 'asc' }] })
	}

	orderByDescending(selector: (item: Input) => any): SubQuerySource<Input> {
		return this.cloneWith({ orders: [{ selector, direction: 'desc' }] })
	}

	thenBy(selector: (item: Input) => any): SubQuerySource<Input> {
		return this.cloneWith({ orders: [...this.orders, { selector, direction: 'asc' }] })
	}

	thenByDescending(selector: (item: Input) => any): SubQuerySource<Input> {
		return this.cloneWith({ orders: [...this.orders, { selector, direction: 'desc' }] })
	}

	skip(n: number): SubQuerySource<Input> {
		if (!Number.isInteger(n) || n < 0) {
			throw new Error(`skip(n) requires a non-negative integer, got ${n}`)
		}
		return this.cloneWith({ skipCount: this.skipCount + n })
	}

	take(n: number): SubQuerySource<Input> {
		if (!Number.isInteger(n) || n < 0) {
			throw new Error(`take(n) requires a non-negative integer, got ${n}`)
		}
		const next = this.takeCount === null ? n : Math.min(this.takeCount, n)
		return this.cloneWith({ takeCount: next })
	}

	distinct(): SubQuerySource<Input> {
		return this.cloneWith({ distinctFlag: true })
	}

	join<Inner extends object, Key, Result extends object>(
		inner: SubQuerySource<Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, inner: Inner | null) => Result,
		mode: JoinKind = 'inner'
	): SubQuerySource<Result> {
		const outer = this.realized()
		const innerRows = Array.isArray(inner) ? inner : inner.toArray()
		const index = new Map<string, Inner[]>()
		for (const row of innerRows) {
			const k = stableKey(innerKey(row))
			const group = index.get(k) ?? []
			group.push(row)
			index.set(k, group)
		}
		const out: Result[] = []
		for (const o of outer) {
			const matches = index.get(stableKey(outerKey(o))) ?? []
			if (matches.length > 0) {
				for (const m of matches) {
					out.push(result(o, m))
				}
			} else if (mode === 'left') {
				out.push(result(o, null))
			}
		}
		return new ArraySubQuerySource<Result>(out)
	}

	groupBy<Key extends LxValue, Result extends object>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): SubQuerySource<Result> {
		// Structural keys: `Map` uses SameValueZero, so two equal-valued
		// object keys would make two groups. Hash by stableKey instead.
		const groups = new Map<string, { key: Key; items: Input[] }>()
		for (const item of this.realized()) {
			const key = keySelector(item)
			const hash = stableKey(key)
			const group = groups.get(hash) ?? { key, items: [] }
			group.items.push(item)
			groups.set(hash, group)
		}

		const results: Result[] = []
		for (const { key, items } of groups.values()) {
			results.push(resultSelector(key, new ArraySubQuerySource<Input>(items)))
		}

		return new ArraySubQuerySource<Result>(results)
	}

	defaultIfEmpty(defaultValue: Input): Input {
		const rows = this.realized()
		return rows.length === 0 ? defaultValue : rows[0]
	}

	count(predicate?: (item: Input) => boolean): number {
		const rows = this.realized()
		return predicate ? rows.filter(predicate).length : rows.length
	}

	sum(selector: (item: Input) => number): number {
		return this.realized().reduce((acc, item) => acc + selector(item), 0)
	}

	avg(selector: (item: Input) => number): number {
		const rows = this.realized()
		if (rows.length === 0) {
			return 0
		}
		const sum = rows.reduce((acc, item) => acc + selector(item), 0)
		return sum / rows.length
	}

	min(selector: (item: Input) => number): number {
		const rows = this.realized()
		if (rows.length === 0) {
			return 0
		}
		return Math.min(...rows.map(selector))
	}

	max(selector: (item: Input) => number): number {
		const rows = this.realized()
		if (rows.length === 0) {
			return 0
		}
		return Math.max(...rows.map(selector))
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
