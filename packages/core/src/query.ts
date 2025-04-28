import type { LxValue } from './lx-types'

/**
 * Base interface for all query sources
 */
export interface QuerySource<Input> {
	where(predicate: (item: Input) => boolean): QuerySource<Input>
	select<Output extends Record<string, LxValue>>(
		selector: (item: Input) => Output
	): QuerySource<Output>
	toArray(): Promise<Input[]>
	first(): Promise<Input | null>
	orderBy(selector: (item: Input) => any): QuerySource<Input>
	orderByDescending(selector: (item: Input) => any): QuerySource<Input>
	groupBy<Key extends LxValue, Result extends Record<string, LxValue>>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: QuerySource<Input>) => Result
	): QuerySource<Result>
	defaultIfEmpty(dft: Input): Promise<Input>

	count(): Promise<number>
	sum(selector: (item: Input) => number): Promise<number>
	avg(selector: (item: Input) => number): Promise<number>
	min(selector: (item: Input) => number): Promise<number>
	max(selector: (item: Input) => number): Promise<number>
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

	abstract where(predicate: (item: Input) => boolean): QuerySource<Input>
	abstract select<Output extends Record<string, LxValue>>(
		selector: (item: Input) => Output
	): QuerySource<Output>
	abstract toArray(): Promise<Input[]>
	abstract first(): Promise<Input | null>
	abstract orderBy(selector: (item: Input) => any): QuerySource<Input>
	abstract orderByDescending(selector: (item: Input) => any): QuerySource<Input>
	abstract groupBy<Key extends LxValue, Result extends Record<string, LxValue>>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: QuerySource<Input>) => Result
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
