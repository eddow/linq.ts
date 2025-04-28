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
	Output extends { [K in keyof Output]: LxValue },
> extends BaseQuerySource<Output> {
	private state: KnexQueryState<Output>

	constructor(knex: Knex, tableName: string, state?: KnexQueryState<Output>) {
		super(knex)
		this.state = state || {
			query: knex(tableName),
			tableName,
		}
	}

	where(predicate: (item: Output) => boolean): QuerySource<Output> {
		const parsedPredicate = parsePredicate(predicate)
		const whereClause = toKnexWhere(parsedPredicate)

		return new KnexQuerySource<Output>(this.source as Knex, this.state.tableName, {
			...this.state,
			query: whereClause(this.state.query.clone()),
		})
	}

	select<U extends Record<string, LxValue>>(selector: (item: Output) => U): QuerySource<U> {
		const parsedSelector = parseObject(selector)
		const selectClause = toKnexSelect(parsedSelector)

		return new KnexQuerySource<U>(this.source as Knex, this.state.tableName, {
			...this.state,
			query: selectClause(this.state.query.clone()),
		})
	}

	protected orderByInternal(
		selector: (item: Output) => any,
		direction: 'asc' | 'desc'
	): QuerySource<Output> {
		const parsedSelector = parseValue(selector)
		const orderByClause = toKnexOrderBy(parsedSelector, direction)

		return new KnexQuerySource<Output>(this.source as Knex, this.state.tableName, {
			...this.state,
			query: orderByClause(this.state.query.clone()),
		})
	}

	async toArray(): Promise<Output[]> {
		return await postProcessKnexQuery(this.state.query)
	}

	async first(): Promise<Output | null> {
		const results = await postProcessKnexQuery<Output>(this.state.query.limit(1))
		return results[0] || null
	}
}

export class KnexQueryProvider implements QueryProvider {
	constructor(private knex: Knex) {}

	from<Input extends { [K in keyof Input]: LxValue }>(tableName: string): QuerySource<Input> {
		return new KnexQuerySource<Input>(this.knex, tableName)
	}
}
