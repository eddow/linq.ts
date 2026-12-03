import type { LxValue } from './lx-types'

export type JoinKind = 'inner' | 'left'

/**
 * Base interface for all query sources
 */
export interface QuerySource<Input extends object> {
	where(predicate: (item: Input) => boolean): QuerySource<Input>
	select<Output extends object>(selector: (item: Input) => Output): QuerySource<Output>
	toArray(): Promise<Input[]>
	first(): Promise<Input | null>
	orderBy(selector: (item: Input) => any): QuerySource<Input>
	orderByDescending(selector: (item: Input) => any): QuerySource<Input>
	/** Secondary sort applied after the current order. `orderBy` resets the list. */
	thenBy(selector: (item: Input) => any): QuerySource<Input>
	/** Secondary descending sort applied after the current order. */
	thenByDescending(selector: (item: Input) => any): QuerySource<Input>
	/** Drop the first `n` rows over the current (ordered or insertion) sequence. */
	skip(n: number): QuerySource<Input>
	/** Keep at most the first `n` rows over the current (ordered or insertion) sequence. */
	take(n: number): QuerySource<Input>
	/** Deduplicate rows by value equality (Array) / SELECT DISTINCT (Knex). */
	distinct(): QuerySource<Input>
	join<Inner extends object, Key, Result extends object>(
		inner: QuerySource<Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, inner: Inner | null) => Result,
		mode?: JoinKind
	): QuerySource<Result>
	groupBy<Key extends LxValue, Result extends object>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): QuerySource<Result>
	defaultIfEmpty(dft: Input): Promise<Input>

	count(predicate?: (item: Input) => boolean): Promise<number>
	sum(selector: (item: Input) => number): Promise<number>
	avg(selector: (item: Input) => number): Promise<number>
	min(selector: (item: Input) => number): Promise<number>
	max(selector: (item: Input) => number): Promise<number>
}

export interface SubQuerySource<Input extends object> {
	where(predicate: (item: Input) => boolean): SubQuerySource<Input>
	select<Output extends object>(selector: (item: Input) => Output): SubQuerySource<Output>
	toArray(): Input[]
	first(): Input | null
	orderBy(selector: (item: Input) => any): SubQuerySource<Input>
	orderByDescending(selector: (item: Input) => any): SubQuerySource<Input>
	thenBy(selector: (item: Input) => any): SubQuerySource<Input>
	thenByDescending(selector: (item: Input) => any): SubQuerySource<Input>
	skip(n: number): SubQuerySource<Input>
	take(n: number): SubQuerySource<Input>
	distinct(): SubQuerySource<Input>
	join<Inner extends object, Key, Result extends object>(
		inner: SubQuerySource<Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, inner: Inner | null) => Result,
		mode?: JoinKind
	): SubQuerySource<Result>
	groupBy<Key extends LxValue, Result extends object>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): SubQuerySource<Result>
	defaultIfEmpty(dft: Input): Input

	count(predicate?: (item: Input) => boolean): number
	sum(selector: (item: Input) => number): number
	avg(selector: (item: Input) => number): number
	min(selector: (item: Input) => number): number
	max(selector: (item: Input) => number): number
}

export type Ordering<Input> = { selector: (item: Input) => any; direction: 'asc' | 'desc' }

/** Stable multi-key comparator shared by both providers' in-memory paths. */
export function compareBy<Input>(a: Input, b: Input, orders: Ordering<any>[]): number {
	for (const { selector, direction } of orders) {
		const av = selector(a)
		const bv = selector(b)
		const c = av < bv ? -1 : av > bv ? 1 : 0
		if (c !== 0) {
			return direction === 'asc' ? c : -c
		}
	}
	return 0
}

/**
 * Interface for query providers that can create query sources
 */
export interface QueryProvider {
	from<Input extends object>(source: any): QuerySource<Input>
}

/**
 * Base implementation of QuerySource that can be extended by specific providers
 */
export abstract class BaseQuerySource<Input extends object> implements QuerySource<Input> {
	protected constructor(protected source: any) {}

	get knex(): any {
		return this.source
	}

	abstract where(predicate: (item: Input) => boolean): QuerySource<Input>
	abstract select<Output extends object>(selector: (item: Input) => Output): QuerySource<Output>
	abstract toArray(): Promise<Input[]>
	abstract first(): Promise<Input | null>
	orderBy(selector: (item: Input) => any): QuerySource<Input> {
		return this.orderByInternal(selector, 'asc')
	}
	orderByDescending(selector: (item: Input) => any): QuerySource<Input> {
		return this.orderByInternal(selector, 'desc')
	}
	protected orderByInternal(
		selector: (item: Input) => any,
		direction: 'asc' | 'desc'
	): QuerySource<Input> {
		throw new Error('orderBySomething must be implemented by the provider')
	}
	protected thenByInternal(
		selector: (item: Input) => any,
		direction: 'asc' | 'desc'
	): QuerySource<Input> {
		throw new Error('thenBySomething must be implemented by the provider')
	}
	thenBy(selector: (item: Input) => any): QuerySource<Input> {
		return this.thenByInternal(selector, 'asc')
	}
	thenByDescending(selector: (item: Input) => any): QuerySource<Input> {
		return this.thenByInternal(selector, 'desc')
	}
	abstract skip(n: number): QuerySource<Input>
	abstract take(n: number): QuerySource<Input>
	abstract distinct(): QuerySource<Input>
	abstract join<Inner extends object, Key, Result extends object>(
		inner: QuerySource<Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, inner: Inner | null) => Result,
		mode?: JoinKind
	): QuerySource<Result>

	abstract groupBy<Key extends LxValue, Result extends object>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): QuerySource<Result>

	async defaultIfEmpty(dft: Input): Promise<Input> {
		return (await this.first()) ?? dft
	}
	abstract count(predicate?: (item: Input) => boolean): Promise<number>
	abstract sum(selector: (item: Input) => number): Promise<number>
	abstract avg(selector: (item: Input) => number): Promise<number>

	abstract min(selector: (item: Input) => number): Promise<number>

	abstract max(selector: (item: Input) => number): Promise<number>
}
