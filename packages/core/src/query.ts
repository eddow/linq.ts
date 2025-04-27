import type { DbObject, DbValue } from './lx-types.js'

/**
 * Base interface for all query sources
 */
export interface QuerySource<T> {
	where(predicate: (item: T) => boolean): QuerySource<T>
	select<U extends DbValue<any> | DbObject<any>>(selector: (item: T) => U): QuerySource<U>
	toArray(): Promise<T[]>
	first(): Promise<T | null>
}

/**
 * Interface for query providers that can create query sources
 */
export interface QueryProvider {
	from<T>(source: any): QuerySource<T>
}

/**
 * Base implementation of QuerySource that can be extended by specific providers
 */
export abstract class BaseQuerySource<T> implements QuerySource<T> {
	protected constructor(protected source: any) {}

	abstract where(predicate: (item: T) => boolean): QuerySource<T>
	abstract select<U>(selector: (item: T) => U): QuerySource<U>
	abstract toArray(): Promise<T[]>

	async first(): Promise<T | null> {
		const results = await this.toArray()
		return results[0] || null
	}
}

/**
 * Array-specific implementation of QuerySource
 */
export class ArrayQuerySource<T> extends BaseQuerySource<T> {
	// biome-ignore lint: The constructor *is* necessary: it makes it public (vs protected) and specifies the type
	constructor(source: T[]) {
		super(source)
	}

	where(predicate: (item: T) => boolean): QuerySource<T> {
		return new ArrayQuerySource<T>((this.source as T[]).filter(predicate))
	}

	select<U>(selector: (item: T) => U): QuerySource<U> {
		return new ArrayQuerySource<U>((this.source as T[]).map(selector))
	}

	async toArray(): Promise<T[]> {
		return this.source as T[]
	}
}

/**
 * Array-specific query provider
 */
export class ArrayQueryProvider implements QueryProvider {
	from<T>(source: T[]): QuerySource<T> {
		return new ArrayQuerySource<T>(source)
	}
}

/**
 * Helper function to create a query from an array
 */
export function from<T>(source: T[]): QuerySource<T> {
	return new ArrayQueryProvider().from(source)
}
