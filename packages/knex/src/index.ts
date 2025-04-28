import { BaseQuerySource, type QueryProvider, type QuerySource } from '@linq.ts/core'
import { type LxValue, parseObject, parsePredicate, parseValue } from '@linq.ts/core/provide'
import type { Knex } from 'knex'
import {
	type KnexQueryState,
	postProcessKnexQuery,
	toKnexOrderBy,
	toKnexSelect,
	toKnexWhere,
} from './engine'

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
}

export class KnexQueryProvider implements QueryProvider {
	constructor(private knex: Knex) {}

	from<Input extends { [K in keyof Input]: LxValue }>(tableName: string): QuerySource<Input> {
		return new KnexQuerySource<Input>(this.knex, tableName)
	}
}
