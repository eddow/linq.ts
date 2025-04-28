import type { LxValue } from './lx-types'
import type { QueryProvider, QuerySource } from './query'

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
