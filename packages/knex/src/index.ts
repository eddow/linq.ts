import {
	BaseQuerySource,
	type LxObject,
	type LxValue,
	type QueryProvider,
	type QuerySource,
	type SubQuerySource,
	parseGroupResult,
	parseObject,
	parsePredicate,
	parseValue,
} from '@linq.ts/core/provide'
import type { Knex } from 'knex'
import {
	type KnexQueryState,
	postProcessKnexQuery,
	toKnexExpr,
	toKnexGroupBy,
	toKnexOrderBy,
	toKnexSelect,
	toKnexWhere,
} from './engine'

export class KnexQuerySource<Input extends LxObject> extends BaseQuerySource<Input> {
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

		return new KnexQuerySource<Input>(this.knex as Knex, this.state.tableName, {
			...this.state,
			query: whereClause(this.state.query.clone()),
		})
	}

	select<Output extends LxObject>(selector: (item: Input) => Output): QuerySource<Output> {
		const parsedSelector = parseObject(selector)
		const selectClause = toKnexSelect(parsedSelector)

		return new KnexQuerySource<Output>(this.knex as Knex, this.state.tableName, {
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

		return new KnexQuerySource<Input>(this.knex as Knex, this.state.tableName, {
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

	groupBy<Key extends LxValue, Result extends LxObject>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): QuerySource<Result> {
		const parsedKeySelector = parseValue(keySelector)
		const parsedResultSelector = parseGroupResult<Input, Key, Result>(resultSelector)

		return new KnexQuerySource<Result>(this.knex as Knex, this.state.tableName, {
			...this.state,
			query: toKnexGroupBy(parsedKeySelector, parsedResultSelector)(this.state.query.clone()),
		})
	}

	// Aggregation methods — selectors compile through toKnexExpr (never
	// string-interpolated), so expressions like `u.age * 2` aggregate too.
	// Knex `.sum/.avg/...` helpers can't take raw expressions portably, so
	// we select the aggregate raw and read the single row back.
	async count(): Promise<number> {
		const result = await this.state.query.count('* as count').first()
		return Number(result?.count ?? 0)
	}

	private async aggregate(fn: 'SUM' | 'AVG' | 'MIN' | 'MAX', selector?: (item: Input) => number): Promise<number> {
		const inner = selector ? toKnexExpr(parseValue(selector)) : { text: '*', bindings: [] as unknown[] }
		const base = this.state.query.clone().clearSelect()
		const q = base.select(base.client.raw(`${fn}(${inner.text}) as value`, inner.bindings))
		const result = await q.first()
		return Number(result?.value ?? 0)
	}

	async sum(selector: (item: Input) => number): Promise<number> {
		return this.aggregate('SUM', selector)
	}

	async avg(selector: (item: Input) => number): Promise<number> {
		return this.aggregate('AVG', selector)
	}

	async min(selector: (item: Input) => number): Promise<number> {
		return this.aggregate('MIN', selector)
	}

	async max(selector: (item: Input) => number): Promise<number> {
		return this.aggregate('MAX', selector)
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
