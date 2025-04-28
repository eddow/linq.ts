import type { LxValue } from './lx-types.js'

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
export abstract class BaseQuerySource<Output extends { [K in keyof Output]: LxValue }>
	implements QuerySource<Output>
{
	protected constructor(protected source: any) {}

	abstract where(predicate: (item: Output) => boolean): QuerySource<Output>
	abstract select<U>(selector: (item: Output) => U): QuerySource<U>
	abstract toArray(): Promise<Output[]>

	async first(): Promise<Output | null> {
		const results = await this.toArray()
		return results[0] || null
	}

	abstract orderBy(selector: (item: Output) => any): QuerySource<Output>
	abstract orderByDescending(selector: (item: Output) => any): QuerySource<Output>
}

/**
 * Array-specific implementation of QuerySource
 */
export class ArrayQuerySource<Input> implements QuerySource<Input> {
	constructor(private source: Input[]) {}

	where(predicate: (item: Input) => boolean): QuerySource<Input> {
		return new ArrayQuerySource<Input>(this.source.filter(predicate))
	}

	select<Output extends Record<string, LxValue>>(
		selector: (item: Input) => Output
	): QuerySource<Output> {
		return new ArrayQuerySource<Output>(this.source.map(selector))
	}

	async toArray(): Promise<Input[]> {
		return this.source
	}

	async first(): Promise<Input | null> {
		return this.source[0] || null
	}

	orderBy(selector: (item: Input) => any): QuerySource<Input> {
		return new ArrayQuerySource<Input>(
			[...this.source].sort((a, b) => {
				const aVal = selector(a)
				const bVal = selector(b)
				return aVal < bVal ? -1 : aVal > bVal ? 1 : 0
			})
		)
	}

	orderByDescending(selector: (item: Input) => any): QuerySource<Input> {
		return new ArrayQuerySource<Input>(
			[...this.source].sort((a, b) => {
				const aVal = selector(a)
				const bVal = selector(b)
				return aVal > bVal ? -1 : aVal < bVal ? 1 : 0
			})
		)
	}
}

/**
 * Array-specific query provider
 */
export class ArrayQueryProvider implements QueryProvider {
	from<Input>(source: Input[]): QuerySource<Input> {
		return new ArrayQuerySource<Input>(source)
	}
}

/**
 * Helper function to create a query from an array
 */
export function from<Input>(source: Input[]): QuerySource<Input> {
	return new ArrayQueryProvider().from(source)
}
