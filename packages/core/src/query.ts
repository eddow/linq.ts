import type { LxObject, LxValue } from './lx-types'

/**
 * Base interface for all query sources
 */
export interface QuerySource<Input> {
	where(predicate: (item: Input) => boolean): QuerySource<Input>
	select<Output extends LxObject>(selector: (item: Input) => Output): QuerySource<Output>
	toArray(): Promise<Input[]>
	first(): Promise<Input | null>
	orderBy(selector: (item: Input) => any): QuerySource<Input>
	orderByDescending(selector: (item: Input) => any): QuerySource<Input>
	groupBy<Key extends LxValue, Result extends LxObject>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): QuerySource<Result>
	defaultIfEmpty(dft: Input): Promise<Input>

	count(): Promise<number>
	sum(selector: (item: Input) => number): Promise<number>
	avg(selector: (item: Input) => number): Promise<number>
	min(selector: (item: Input) => number): Promise<number>
	max(selector: (item: Input) => number): Promise<number>
}

export interface SubQuerySource<Input> {
	where(predicate: (item: Input) => boolean): SubQuerySource<Input>
	select<Output extends LxObject>(selector: (item: Input) => Output): SubQuerySource<Output>
	toArray(): Input[]
	first(): Input | null
	orderBy(selector: (item: Input) => any): SubQuerySource<Input>
	orderByDescending(selector: (item: Input) => any): SubQuerySource<Input>
	groupBy<Key extends LxValue, Result extends LxValue>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): SubQuerySource<Result>
	defaultIfEmpty(dft: Input): Input

	count(): number
	sum(selector: (item: Input) => number): number
	avg(selector: (item: Input) => number): number
	min(selector: (item: Input) => number): number
	max(selector: (item: Input) => number): number
}

/**
 * Interface for query providers that can create query sources
 */
export interface QueryProvider {
	from<Input extends { [K in keyof Input]: LxValue }>(source: any): QuerySource<Input>
}

/**
 * Base implementation of QuerySource that can be extended by specific providers
 */
export abstract class BaseQuerySource<Input extends { [K in keyof Input]: LxValue }>
	implements QuerySource<Input>
{
	protected constructor(protected source: any) {}

	get knex(): any {
		return this.source
	}

	abstract where(predicate: (item: Input) => boolean): QuerySource<Input>
	abstract select<Output extends LxObject>(selector: (item: Input) => Output): QuerySource<Output>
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

	abstract groupBy<Key extends LxValue, Result extends LxObject>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): QuerySource<Result>

	async defaultIfEmpty(dft: Input): Promise<Input> {
		return (await this.first()) ?? dft
	}
	abstract count(): Promise<number>
	abstract sum(selector: (item: Input) => number): Promise<number>
	abstract avg(selector: (item: Input) => number): Promise<number>

	abstract min(selector: (item: Input) => number): Promise<number>

	abstract max(selector: (item: Input) => number): Promise<number>
}
