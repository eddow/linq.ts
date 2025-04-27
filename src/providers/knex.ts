import type { Knex } from 'knex'
import { DbObject, DbOperator, type DbValue, GivenDbValue, VariableDbValue } from '../lx-types.js'
import { parseObject, parsePredicate } from '../parse.js'
import { BaseQuerySource, type QueryProvider, type QuerySource } from '../query.js'

// Operator type constants
const COMPARISON_OPERATORS = ['>', '<', '>=', '<=', '==', '!='] as const
const ARITHMETIC_OPERATORS = ['+', '-', '*', '/', '%'] as const
const STRING_OPERATORS = [
	'toUpperCase',
	'toLowerCase',
	'startsWith',
	'endsWith',
	'contains',
] as const
const BOOLEAN_STRING_OPERATORS = ['startsWith', 'endsWith', 'contains'] as const

// Private Use Area characters boolean markers
const booleanMarkers = { true: '\uEE10', false: '\uEE11' }
const usedMarkers = { '\uEE10': true, '\uEE11': false }

type ComparisonOperator = (typeof COMPARISON_OPERATORS)[number]
type ArithmeticOperator = (typeof ARITHMETIC_OPERATORS)[number]
type StringOperator = (typeof STRING_OPERATORS)[number]
type BooleanStringOperator = (typeof BOOLEAN_STRING_OPERATORS)[number]

function isComparisonOperator(op: string): op is ComparisonOperator {
	return COMPARISON_OPERATORS.includes(op as ComparisonOperator)
}

function isArithmeticOperator(op: string): op is ArithmeticOperator {
	return ARITHMETIC_OPERATORS.includes(op as ArithmeticOperator)
}

function isStringOperator(op: string): op is StringOperator {
	return STRING_OPERATORS.includes(op as StringOperator)
}

function isBooleanStringOperator(op: string): op is BooleanStringOperator {
	return BOOLEAN_STRING_OPERATORS.includes(op as BooleanStringOperator)
}

function toKnexWhere(predicate: DbValue<boolean>): (query: any) => any {
	return (query) => {
		if (predicate instanceof DbOperator) {
			const op = predicate.operator
			const operators = predicate.operators

			if (operators.length === 0) {
				throw new Error('Operator requires at least one operand')
			}

			// Handle logical operators (AND, OR)
			if (op === '&&') {
				return query.where((q: any) => {
					for (const operator of operators) {
						q.andWhere(toKnexWhere(operator as DbValue<boolean>)(q))
					}
				})
			}

			if (op === '||') {
				return query.where((q: any) => {
					for (const operator of operators) {
						q.orWhere(toKnexWhere(operator as DbValue<boolean>)(q))
					}
				})
			}

			// Handle comparison operators
			if (isComparisonOperator(op)) {
				if (operators.length === 2) {
					const [left, right] = operators

					// Handle direct column comparisons
					if (left instanceof VariableDbValue && right instanceof GivenDbValue) {
						return query.where(left.name, op, right.value)
					}

					// Handle complex expressions
					if (left instanceof DbOperator || right instanceof DbOperator) {
						const leftValue = left instanceof DbOperator ? toKnexWhere(left)(query) : left
						const rightValue = right instanceof DbOperator ? toKnexWhere(right)(query) : right

						if (left instanceof VariableDbValue) {
							return query.where(left.name, op, rightValue)
						}
						if (right instanceof VariableDbValue) {
							return query.where(right.name, op, leftValue)
						}
					}
				}
			}

			// Handle arithmetic operators
			if (isArithmeticOperator(op)) {
				if (operators.length === 2) {
					const [left, right] = operators
					if (left instanceof VariableDbValue && right instanceof GivenDbValue) {
						return query.whereRaw(`?? ${op} ?`, [left.name, right.value])
					}
				}
			}

			// Handle string operations
			if (isStringOperator(op)) {
				if (isBooleanStringOperator(op)) {
					if (operators.length === 2) {
						const [str, search] = operators
						if (str instanceof VariableDbValue && search instanceof GivenDbValue) {
							const pattern =
								op === 'startsWith'
									? `${search.value}%`
									: op === 'endsWith'
										? `%${search.value}`
										: `%${search.value}%`
							return query.where(str.name, 'like', pattern)
						}
					}
				} else {
					throw new Error(
						`String operator '${op}' is not supported in WHERE clauses as it does not return a boolean value`
					)
				}
			}
		}

		throw new Error(`Unsupported predicate structure for Knex: ${predicate}`)
	}
}

function toKnexSelect(selector: DbValue<any> | DbObject<any>): (query: any) => any {
	return (query) => {
		if (selector instanceof DbObject) {
			const selectObj: Record<string, any> = {}
			for (const [key, value] of Object.entries(selector.properties)) {
				if (value instanceof VariableDbValue) {
					selectObj[key] = value.name
				} else if (value instanceof DbOperator) {
					const op = value.operator
					const operators = value.operators

					if (isStringOperator(op)) {
						if (op === 'toUpperCase' || op === 'toLowerCase') {
							if (operators.length === 1 && operators[0] instanceof VariableDbValue) {
								const sqlFunc = op === 'toUpperCase' ? 'UPPER' : 'LOWER'
								selectObj[key] = query.client.raw(`${sqlFunc}(??)`, [operators[0].name])
							}
						} else if (isBooleanStringOperator(op)) {
							if (operators.length === 2) {
								const [str, search] = operators
								if (str instanceof VariableDbValue && search instanceof GivenDbValue) {
									const pattern =
										op === 'startsWith'
											? `${search.value}%`
											: op === 'endsWith'
												? `%${search.value}`
												: `%${search.value}%`
									selectObj[key] = query.client.raw('CASE WHEN ?? LIKE ? THEN ? ELSE ? END', [
										str.name,
										pattern,
										booleanMarkers.true,
										booleanMarkers.false,
									])
								}
							}
						}
					} else if (isArithmeticOperator(op)) {
						if (operators.length === 2) {
							const [left, right] = operators
							if (left instanceof VariableDbValue && right instanceof GivenDbValue) {
								selectObj[key] = query.client.raw(`?? ${op} ?`, [left.name, right.value])
							}
						}
					} else if (isComparisonOperator(op)) {
						if (operators.length === 2) {
							const [left, right] = operators
							if (left instanceof VariableDbValue && right instanceof GivenDbValue) {
								selectObj[key] = query.client.raw(`CASE WHEN ?? ${op} ? THEN ? ELSE ? END`, [
									left.name,
									right.value,
									booleanMarkers.true,
									booleanMarkers.false,
								])
							}
						}
					}
				}
			}
			return query.select(selectObj)
		}

		if (selector instanceof DbOperator) {
			const op = selector.operator
			const operators = selector.operators

			if (isStringOperator(op)) {
				if (op === 'toUpperCase' || op === 'toLowerCase') {
					if (operators.length === 1 && operators[0] instanceof VariableDbValue) {
						const sqlFunc = op === 'toUpperCase' ? 'UPPER' : 'LOWER'
						return query.select(query.client.raw(`${sqlFunc}(??)`, [operators[0].name]))
					}
				}
			} else if (isArithmeticOperator(op)) {
				if (operators.length === 2) {
					const [left, right] = operators
					if (left instanceof VariableDbValue && right instanceof GivenDbValue) {
						return query.select(query.client.raw(`?? ${op} ?`, [left.name, right.value]))
					}
				}
			} else if (isComparisonOperator(op)) {
				if (operators.length === 2) {
					const [left, right] = operators
					if (left instanceof VariableDbValue && right instanceof GivenDbValue) {
						return query.select(
							query.client.raw(`CASE WHEN ?? ${op} ? THEN ? ELSE ? END`, [
								left.name,
								right.value,
								booleanMarkers.true,
								booleanMarkers.false,
							])
						)
					}
				}
			}
		}

		if (selector instanceof VariableDbValue) {
			return query.select(selector.name)
		}

		throw new Error(`Unsupported selector structure for Knex: ${selector}`)
	}
}

interface KnexQueryState<T> {
	query: Knex.QueryBuilder
	tableName: string
}

export class KnexQuerySource<T> extends BaseQuerySource<T> {
	private state: KnexQueryState<T>

	constructor(knex: Knex, tableName: string, state?: KnexQueryState<T>) {
		super(knex)
		this.state = state || {
			query: knex(tableName),
			tableName,
		}
	}

	where(predicate: (item: T) => boolean): QuerySource<T> {
		const parsedPredicate = parsePredicate(predicate)
		const whereClause = toKnexWhere(parsedPredicate)

		return new KnexQuerySource<T>(this.source as Knex, this.state.tableName, {
			...this.state,
			query: whereClause(this.state.query.clone()),
		})
	}

	select<U>(selector: (item: T) => U): QuerySource<U> {
		// @ts-ignore - parsePredicate expects a boolean function but we're using it for selectors
		const parsedSelector = parseObject(selector)
		const selectClause = toKnexSelect(parsedSelector)

		return new KnexQuerySource<U>(this.source as Knex, this.state.tableName, {
			...this.state,
			query: selectClause(this.state.query.clone()),
		})
	}

	async toArray(): Promise<T[]> {
		const results = await this.state.query
		return results.map((row: Record<string, any>) => {
			const convertedRow: any = {}
			for (const [key, value] of Object.entries(row)) {
				convertedRow[key] = usedMarkers[value as keyof typeof usedMarkers] ?? value
			}
			return convertedRow as T
		})
	}
}

export class KnexQueryProvider implements QueryProvider {
	constructor(private knex: Knex) {}

	from<T>(tableName: string): QuerySource<T> {
		return new KnexQuerySource<T>(this.knex, tableName)
	}
}
