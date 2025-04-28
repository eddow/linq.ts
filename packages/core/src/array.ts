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

	groupBy<Key extends LxValue, Result extends Record<string, LxValue>>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: QuerySource<Input>) => Result
	): QuerySource<Result> {
		const groups = new Map<Key, Input[]>()
		for (const item of this.source) {
			const key = keySelector(item)
			const group = groups.get(key) || []
			group.push(item)
			groups.set(key, group)
		}

		const results: Result[] = []
		for (const [key, items] of groups) {
			results.push(resultSelector(key, new ArrayQuerySource<Input>(items)))
		}

		return new ArrayQuerySource<Result>(results)
	}

	defaultIfEmpty(defaultValue: Input): Promise<Input> {
		return Promise.resolve(this.source.length === 0 ? defaultValue : this.source[0])
	}

	count(): Promise<number> {
		return Promise.resolve(this.source.length)
	}

	sum(selector: (item: Input) => number): Promise<number> {
		return Promise.resolve(this.source.reduce((acc, item) => acc + selector(item), 0))
	}

	avg(selector: (item: Input) => number): Promise<number> {
		if (this.source.length === 0) {
			return Promise.resolve(0)
		}
		const sum = this.source.reduce((acc, item) => acc + selector(item), 0)
		return Promise.resolve(sum / this.source.length)
	}

	min(selector: (item: Input) => number): Promise<number> {
		if (this.source.length === 0) {
			return Promise.resolve(0)
		}
		return Promise.resolve(Math.min(...this.source.map(selector)))
	}

	max(selector: (item: Input) => number): Promise<number> {
		if (this.source.length === 0) {
			return Promise.resolve(0)
		}
		return Promise.resolve(Math.max(...this.source.map(selector)))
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
