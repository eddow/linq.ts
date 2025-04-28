import type { LxObject, LxValue } from './lx-types'
import type { QueryProvider, QuerySource, SubQuerySource } from './query'

/**
 * Array-specific implementation of QuerySource
 */
export class ArraySubQuerySource<Input> implements SubQuerySource<Input> {
	constructor(private source: Input[]) {}

	where(predicate: (item: Input) => boolean): SubQuerySource<Input> {
		return new ArraySubQuerySource<Input>(this.source.filter(predicate))
	}

	select<Output extends LxObject>(selector: (item: Input) => Output): SubQuerySource<Output> {
		return new ArraySubQuerySource<Output>(this.source.map(selector))
	}

	toArray(): Input[] {
		return this.source
	}

	first(): Input | null {
		return this.source[0] || null
	}

	orderBy(selector: (item: Input) => any): SubQuerySource<Input> {
		return new ArraySubQuerySource<Input>(
			[...this.source].sort((a, b) => {
				const aVal = selector(a)
				const bVal = selector(b)
				return aVal < bVal ? -1 : aVal > bVal ? 1 : 0
			})
		)
	}

	orderByDescending(selector: (item: Input) => any): SubQuerySource<Input> {
		return new ArraySubQuerySource<Input>(
			[...this.source].sort((a, b) => {
				const aVal = selector(a)
				const bVal = selector(b)
				return aVal > bVal ? -1 : aVal < bVal ? 1 : 0
			})
		)
	}

	groupBy<Key extends LxValue, Result extends LxValue>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): SubQuerySource<Result> {
		const groups = new Map<Key, Input[]>()
		for (const item of this.source) {
			const key = keySelector(item)
			const group = groups.get(key) || []
			group.push(item)
			groups.set(key, group)
		}

		const results: Result[] = []
		for (const [key, items] of groups) {
			results.push(resultSelector(key, new ArraySubQuerySource<Input>(items)))
		}

		return new ArraySubQuerySource<Result>(results)
	}

	defaultIfEmpty(defaultValue: Input): Input {
		return this.source.length === 0 ? defaultValue : this.source[0]
	}

	count(): number {
		return this.source.length
	}

	sum(selector: (item: Input) => number): number {
		return this.source.reduce((acc, item) => acc + selector(item), 0)
	}

	avg(selector: (item: Input) => number): number {
		if (this.source.length === 0) {
			return 0
		}
		const sum = this.source.reduce((acc, item) => acc + selector(item), 0)
		return sum / this.source.length
	}

	min(selector: (item: Input) => number): number {
		if (this.source.length === 0) {
			return 0
		}
		return Math.min(...this.source.map(selector))
	}

	max(selector: (item: Input) => number): number {
		if (this.source.length === 0) {
			return 0
		}
		return Math.max(...this.source.map(selector))
	}
}

export class ArrayQuerySource<Input> implements QuerySource<Input> {
	static from<Input>(source: Input[]): ArrayQuerySource<Input> {
		return new ArrayQuerySource(new ArraySubQuerySource(source))
	}
	private constructor(private directSource: SubQuerySource<Input>) {}

	where(predicate: (item: Input) => boolean): QuerySource<Input> {
		return new ArrayQuerySource(this.directSource.where(predicate))
	}

	select<Output extends LxObject>(selector: (item: Input) => Output): QuerySource<Output> {
		return new ArrayQuerySource(this.directSource.select(selector))
	}

	toArray(): Promise<Input[]> {
		return Promise.resolve(this.directSource.toArray())
	}

	first(): Promise<Input | null> {
		return Promise.resolve(this.directSource.first())
	}

	orderBy(selector: (item: Input) => any): QuerySource<Input> {
		return new ArrayQuerySource(this.directSource.orderBy(selector))
	}

	orderByDescending(selector: (item: Input) => any): QuerySource<Input> {
		return new ArrayQuerySource(this.directSource.orderByDescending(selector))
	}

	groupBy<Key extends LxValue, Result extends LxValue>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): QuerySource<Result> {
		return new ArrayQuerySource(this.directSource.groupBy(keySelector, resultSelector))
	}

	defaultIfEmpty(defaultValue: Input): Promise<Input> {
		return Promise.resolve(this.directSource.defaultIfEmpty(defaultValue))
	}

	count(): Promise<number> {
		return Promise.resolve(this.directSource.count())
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
	from<Input>(source: Input[]): QuerySource<Input> {
		return ArrayQuerySource.from<Input>(source)
	}
}

/**
 * Helper function to create a query from an array
 */
export function from<Input>(source: Input[]): QuerySource<Input> {
	return new ArrayQueryProvider().from(source)
}
