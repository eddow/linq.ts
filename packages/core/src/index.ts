// Reexport your entry components here

import type { LxValue } from './lx-types'
import type { QuerySource } from './query'

export * from './query'
export * from './array'
export * from './parse'
export * from './lx-types'

export abstract class BaseQuerySource<Input extends { [K in keyof Input]: LxValue }>
	implements QuerySource<Input>
{
	constructor(protected source: any) {}

	abstract where(predicate: (item: Input) => boolean): QuerySource<Input>
	abstract select<Output extends Record<string, LxValue>>(
		selector: (item: Input) => Output
	): QuerySource<Output>
	abstract toArray(): Promise<Input[]>
	abstract first(): Promise<Input | null>

	orderBy(selector: (item: Input) => any): QuerySource<Input> {
		return this.orderByInternal(selector, 'asc')
	}

	orderByDescending(selector: (item: Input) => any): QuerySource<Input> {
		return this.orderByInternal(selector, 'desc')
	}

	protected abstract orderByInternal(
		selector: (item: Input) => any,
		direction: 'asc' | 'desc'
	): QuerySource<Input>
}
