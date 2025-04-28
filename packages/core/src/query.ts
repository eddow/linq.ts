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

	async first(): Promise<Input | null> {
		const results = await this.toArray()
		return results[0] || null
	}

	async defaultIfEmpty(dft: Input): Promise<Input> {
		return (await this.first()) ?? dft
	}

	abstract orderBy(selector: (item: Input) => any): QuerySource<Input>
	abstract orderByDescending(selector: (item: Input) => any): QuerySource<Input>
}
