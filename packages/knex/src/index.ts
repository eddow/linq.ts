import {
	BaseQuerySource,
	type JoinKind,
	type LxValue,
	type QueryProvider,
	type QuerySource,
	type SubQuerySource,
	parseGroupResult,
	parseJoinResult,
	parseObject,
	parsePredicate,
	parseValue,
} from '@linq.ts/core/provide'
import type { Knex } from 'knex'
import {
	type KnexOrdering,
	type KnexQueryState,
	initialKnexState,
	nextJoinAlias,
	postProcessKnexQuery,
	toKnexExpr,
	toKnexGroupBy,
	toKnexJoin,
	toKnexOrderChain,
	toKnexSelect,
	toKnexWhere,
} from './engine'

export class KnexQuerySource<Input extends object> extends BaseQuerySource<Input> {
	private state: KnexQueryState<Input>

	constructor(knex: Knex, tableName: string, state?: KnexQueryState<Input>) {
		super(knex)
		this.state = state || initialKnexState<Input>(knex, tableName)
	}

	/** Clone with a query-builder transform + state patch. */
	private cloneWith(
		mutate: (query: Knex.QueryBuilder) => Knex.QueryBuilder,
		patch?: Partial<Omit<KnexQueryState<Input>, 'query' | 'tableName'>>
	): KnexQuerySource<Input> {
		return new KnexQuerySource<Input>(this.knex as Knex, this.state.tableName, {
			...this.state,
			...(patch ?? {}),
			query: mutate(this.state.query.clone()),
		})
	}

	where(predicate: (item: Input) => boolean): QuerySource<Input> {
		const parsedPredicate = parsePredicate(predicate)
		const whereClause = toKnexWhere(parsedPredicate)

		return this.cloneWith(whereClause)
	}

	select<Output extends object>(selector: (item: Input) => Output): QuerySource<Output> {
		const parsedSelector = parseObject(selector)
		const selectClause = toKnexSelect(parsedSelector)

		return this.cloneWith(selectClause) as unknown as KnexQuerySource<Output>
	}

	protected orderByInternal(
		selector: (item: Input) => any,
		direction: 'asc' | 'desc'
	): QuerySource<Input> {
		const parsedSelector = parseValue(selector)
		const orders: KnexOrdering[] = [{ selector: parsedSelector, direction }]

		return this.cloneWith(toKnexOrderChain(orders), { orders })
	}

	protected thenByInternal(
		selector: (item: Input) => any,
		direction: 'asc' | 'desc'
	): QuerySource<Input> {
		const parsedSelector = parseValue(selector)
		const orders: KnexOrdering[] = [...this.state.orders, { selector: parsedSelector, direction }]

		return this.cloneWith(toKnexOrderChain(orders), { orders })
	}

	skip(n: number): QuerySource<Input> {
		if (!Number.isInteger(n) || n < 0) {
			throw new Error(`skip(n) requires a non-negative integer, got ${n}`)
		}
		return this.cloneWith(
			(query) => {
				// Knex offset without limit is a no-op in some dialects; a
				// cap of -1 (sqlite “no limit”) keeps the OFFSET effective.
				if (this.state.takeCount === null) {
					return query.offset(n).limit(-1)
				}
				return query.offset(this.state.skipCount + n)
			},
			{ skipCount: this.state.skipCount + n }
		)
	}

	take(n: number): QuerySource<Input> {
		if (!Number.isInteger(n) || n < 0) {
			throw new Error(`take(n) requires a non-negative integer, got ${n}`)
		}
		const next = this.state.takeCount === null ? n : Math.min(this.state.takeCount, n)
		return this.cloneWith((query) => query.limit(next), { takeCount: next })
	}

	distinct(): QuerySource<Input> {
		return this.cloneWith((query) => query.distinct(), { distinctFlag: true })
	}

	join<Inner extends object, Key, Result extends object>(
		inner: QuerySource<Inner> | Inner[] | string,
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, inner: Inner | null) => Result,
		mode: JoinKind = 'inner'
	): QuerySource<Result> {
		// Knex joins another *table*, not in-memory rows: the inner side must
		// be a table name or a KnexQuerySource over one table.
		let innerTable: string
		if (typeof inner === 'string') {
			innerTable = inner
		} else if (Array.isArray(inner)) {
			throw new Error(
				'Knex join of in-memory rows is not supported: pass a table name or a KnexQuerySource over one table'
			)
		} else if (inner instanceof KnexQuerySource) {
			innerTable = (inner as KnexQuerySource<Inner>).state.tableName
			const innerState = (inner as KnexQuerySource<Inner>).state
			if (
				innerState.skipCount > 0 ||
				innerState.takeCount !== null ||
				innerState.distinctFlag ||
				innerState.orders.length > 0 ||
				innerState.joinCount > 0
			) {
				throw new Error(
					'Knex join of a filtered/ordered inner query is not supported yet: pass a plain table name or an unfiltered KnexQuerySource'
				)
			}
		} else {
			throw new Error(
				'Knex join of an async QuerySource is not supported: pass a table name or a KnexQuerySource over one table'
			)
		}
		const innerAlias = nextJoinAlias(this.state.joinCount)
		const joinClause = toKnexJoin({
			innerTable,
			innerAlias,
			outerAlias: this.state.tableName,
			outerKey: parseValue(outerKey as (item: Input) => LxValue, 'outer'),
			innerKey: parseValue(innerKey as unknown as (item: Input) => LxValue, 'inner'),
			result: parseJoinResult(result),
			mode,
		})
		return this.cloneWith(joinClause, { joinCount: this.state.joinCount + 1 }) as unknown as KnexQuerySource<Result>
	}

	async toArray(): Promise<Input[]> {
		return await postProcessKnexQuery(this.state.query)
	}

	async first(): Promise<Input | null> {
		const results = await postProcessKnexQuery<Input>(this.state.query.limit(1))
		return results[0] || null
	}

	groupBy<Key extends LxValue, Result extends object>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
	): QuerySource<Result> {
		const parsedKeySelector = parseValue(keySelector)
		const parsedResultSelector = parseGroupResult<Input, Key, Result>(resultSelector)

		return this.cloneWith(
			toKnexGroupBy(parsedKeySelector, parsedResultSelector)
		) as unknown as KnexQuerySource<Result>
	}

	// Aggregation methods — selectors compile through toKnexExpr (never
	// string-interpolated), so expressions like `u.age * 2` aggregate too.
	// Knex `.sum/.avg/...` helpers can't take raw expressions portably, so
	// we select the aggregate raw and read the single row back.
	//
	// `skip`/`take` narrow the aggregated set: when either is set the
	// aggregate runs over a subquery of the effective rows, so
	// `orderBy(age).skip(1).take(2).sum(age)` sums the window, not the table.
	private aggregateBase(): Knex.QueryBuilder {
		if (this.state.skipCount === 0 && this.state.takeCount === null) {
			return this.state.query.clone().clearSelect()
		}
		const knex = this.knex as Knex
		return knex.queryBuilder().select('*').from(this.state.query.clone().as('__agg'))
	}

	async count(predicate?: (item: Input) => boolean): Promise<number> {
		const base = this.aggregateBase()
		if (predicate) {
			const expr = toKnexExpr(parsePredicate(predicate), true)
			base.whereRaw(expr.text, expr.bindings as string[])
		}
		const result = await base.count('* as count').first()
		return Number(result?.count ?? 0)
	}

	private async aggregate(fn: 'SUM' | 'AVG' | 'MIN' | 'MAX', selector?: (item: Input) => number): Promise<number> {
		const inner = selector ? toKnexExpr(parseValue(selector)) : { text: '*', bindings: [] as string[] }
		const base = this.aggregateBase()
		const q = base.select(base.client.raw(`${fn}(${inner.text}) as value`, inner.bindings as string[]))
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

	from<Input extends object>(tableName: string): KnexQuerySource<Input> {
		return new KnexQuerySource<Input>(this.knex, tableName)
	}
}
