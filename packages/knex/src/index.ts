import { BaseQuerySource, type QueryProvider, type QuerySource } from '@linq.ts/core'
import {
	type LxValue,
	VariableDbValue,
	parseGroupBy,
	parseObject,
	parsePredicate,
	parseValue,
} from '@linq.ts/core/provide'
import type { Knex } from 'knex'
import {
	type KnexQueryState,
	postProcessKnexQuery,
	toKnexGroupBy,
	toKnexOrderBy,
	toKnexSelect,
	toKnexWhere,
} from './engine'

class KnexGroupedQuerySource<
	Input extends { [K in keyof Input]: LxValue },
	Key extends LxValue,
	Result extends Record<string, LxValue>,
> extends BaseQuerySource<Result> {
	constructor(
		protected source: Knex,
		private state: KnexQueryState<Input>,
		private keySelector: (item: Input) => Key,
		private resultSelector: (key: Key, items: QuerySource<Input>) => Result
	) {
		super(source)
	}

	async toArray(): Promise<Result[]> {
		const results = (await postProcessKnexQuery(this.state.query)) as (Input & {
			_count: LxValue
			_values: string | null
		})[]
		return results.map((group) => {
			const key = this.keySelector(group as Input)
			const values = group._values ? (JSON.parse(group._values) as string[]) : []
			const groupedField = Object.keys(group).find((k) => k !== '_count' && k !== '_values')!
			const items = values.map((value) => {
				// Create a new object with all properties except the special fields
				const item = Object.fromEntries(
					Object.entries(group).filter(([k]) => k !== '_count' && k !== '_values')
				) as Input
				// Set the grouped field to the current value
				;(item as any)[groupedField] = value
				return item
			})
			// Create a new QuerySource for the items
			const itemsSource = new KnexQuerySource<Input>(this.source as Knex, this.state.tableName, {
				...this.state,
				query: this.state.query.clone().whereIn(groupedField, values),
			})
			return this.resultSelector(key, itemsSource)
		})
	}

	async first(): Promise<Result | null> {
		const results = await this.toArray()
		return results[0] || null
	}

	// These methods are not supported for grouped queries
	where(predicate: (item: Result) => boolean): QuerySource<Result> {
		throw new Error('Filtering is not supported on grouped queries')
	}

	select<Output extends Record<string, LxValue>>(
		selector: (item: Result) => Output
	): QuerySource<Output> {
		throw new Error('Projection is not supported on grouped queries')
	}

	orderBy(selector: (item: Result) => any): QuerySource<Result> {
		throw new Error('Ordering is not supported on grouped queries')
	}

	orderByDescending(selector: (item: Result) => any): QuerySource<Result> {
		throw new Error('Ordering is not supported on grouped queries')
	}

	groupBy<GroupKey extends LxValue, GroupResult extends Record<string, LxValue>>(
		keySelector: (item: Result) => GroupKey,
		resultSelector: (key: GroupKey, items: Result[]) => GroupResult
	): QuerySource<GroupResult> {
		throw new Error('Nested grouping is not supported')
	}

	protected orderByInternal(
		selector: (item: Result) => any,
		direction: 'asc' | 'desc'
	): QuerySource<Result> {
		throw new Error('Ordering is not supported on grouped queries')
	}
}

export class KnexQuerySource<
	Input extends { [K in keyof Input]: LxValue },
> extends BaseQuerySource<Input> {
	private state: KnexQueryState<Input>

	constructor(knex: Knex, tableName: string, state?: KnexQueryState<Input>) {
		super(knex)
		this.state = state || {
			query: knex(tableName),
			tableName,
		}
	}

	where(predicate: (item: Input) => boolean): QuerySource<Input> {
		const parsedPredicate = parsePredicate(predicate)
		const whereClause = toKnexWhere(parsedPredicate)

		return new KnexQuerySource<Input>(this.source as Knex, this.state.tableName, {
			...this.state,
			query: whereClause(this.state.query.clone()),
		})
	}

	select<Output extends Record<string, LxValue>>(
		selector: (item: Input) => Output
	): QuerySource<Output> {
		const parsedSelector = parseObject(selector)
		const selectClause = toKnexSelect(parsedSelector)

		return new KnexQuerySource<Output>(this.source as Knex, this.state.tableName, {
			...this.state,
			query: selectClause(this.state.query.clone()),
		})
	}

	protected orderByInternal(
		selector: (item: Input) => any,
		direction: 'asc' | 'desc'
	): QuerySource<Input> {
		const parsedSelector = parseValue(selector)
		const orderByClause = toKnexOrderBy(parsedSelector, direction)

		return new KnexQuerySource<Input>(this.source as Knex, this.state.tableName, {
			...this.state,
			query: orderByClause(this.state.query.clone()),
		})
	}

	async toArray(): Promise<Input[]> {
		return await postProcessKnexQuery(this.state.query)
	}

	async first(): Promise<Input | null> {
		const results = await postProcessKnexQuery<Input>(this.state.query.limit(1))
		return results[0] || null
	}

	groupBy<Key extends LxValue, Result extends Record<string, LxValue>>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: QuerySource<Input>) => Result
	): QuerySource<Result> {
		const parsedKeySelector = parseGroupBy(keySelector)

		// Create a subquery that groups by the key selector
		const groupByClause = toKnexGroupBy<Input, Key, Result>(
			{ properties: { key: parsedKeySelector } },
			(key, items) => {
				// Create a new QuerySource for the items in this group
				if (!(parsedKeySelector instanceof VariableDbValue)) {
					throw new Error('Group by key must be a column name')
				}
				const columnName = (parsedKeySelector as VariableDbValue<Key>).name
				const itemsSource = new KnexQuerySource<Input>(this.source as Knex, this.state.tableName, {
					...this.state,
					query: this.state.query.clone().where(columnName, key),
				})
				return resultSelector(key, itemsSource)
			}
		)

		// Apply the group by clause to the query
		const query = groupByClause(this.state.query.clone())

		// Create a new grouped query source that will transform the results
		return new KnexGroupedQuerySource<Input, Key, Result>(
			this.source as Knex,
			{ ...this.state, query },
			keySelector,
			resultSelector
		)
	}

	// Aggregation methods
	async count(): Promise<number> {
		const result = await this.state.query.count('* as count').first()
		return Number(result?.count ?? 0)
	}

	async sum(selector: (item: Input) => number): Promise<number> {
		const column = parseValue(selector)
		const result = await this.state.query.sum(`${column} as sum`).first()
		return Number(result?.sum ?? 0)
	}

	async avg(selector: (item: Input) => number): Promise<number> {
		const column = parseValue(selector)
		const result = await this.state.query.avg(`${column} as avg`).first()
		return Number(result?.avg ?? 0)
	}

	async min(selector: (item: Input) => number): Promise<number> {
		const column = parseValue(selector)
		const result = await this.state.query.min(`${column} as min`).first()
		return Number(result?.min ?? 0)
	}

	async max(selector: (item: Input) => number): Promise<number> {
		const column = parseValue(selector)
		const result = await this.state.query.max(`${column} as max`).first()
		return Number(result?.max ?? 0)
	}

	async defaultIfEmpty(defaultValue: Input): Promise<Input> {
		const result = await this.state.query.first()
		return result ?? defaultValue
	}
}

export class KnexQueryProvider implements QueryProvider {
	constructor(private knex: Knex) {}

	from<Input extends { [K in keyof Input]: LxValue }>(tableName: string): QuerySource<Input> {
		return new KnexQuerySource<Input>(this.knex, tableName)
	}
}
