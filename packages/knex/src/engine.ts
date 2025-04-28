import {
	DbObject,
	DbOperator,
	type DbValue,
	GivenDbValue,
	type LxValue,
	VariableDbValue,
	isArithmeticOperator,
	isBooleanStringOperator,
	isComparisonOperator,
	isStringOperator,
} from '@linq.ts/core/provide'
import type { Knex } from 'knex'

// Private Use Area characters boolean markers
const booleanMarkers = { true: '\uEE10', false: '\uEE11' }
const usedMarkers = { '\uEE10': true, '\uEE11': false }

export async function postProcessKnexQuery<Output extends { [K in keyof Output]: LxValue }>(
	output: Promise<Output[]>
): Promise<Output[]> {
	const results = await output
	return results.map((row: Record<string, any>) => {
		const convertedRow: any = {}
		for (const [key, value] of Object.entries(row)) {
			if (key.startsWith('_') && key.endsWith('_values')) {
				// Handle grouped values
				const originalKey = key.slice(1, -7) // Remove '_' prefix and '_values' suffix
				convertedRow[originalKey] = value ? value.split(',') : []
			} else if (key === '_count') {
				convertedRow.count = Number.parseInt(value, 10)
			} else {
				convertedRow[key] = usedMarkers[value as keyof typeof usedMarkers] ?? value
			}
		}
		return convertedRow as Output
	})
}
export function toKnexWhere(predicate: DbValue<boolean>): (query: any) => any {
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

export function toKnexSelect(selector: DbValue<any> | DbObject<any>): (query: any) => any {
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

export function toKnexOrderBy(
	selector: DbValue<any> | DbObject<any>,
	direction: 'asc' | 'desc'
): (query: any) => any {
	return (query) => {
		if (selector instanceof DbObject) {
			for (const [key, value] of Object.entries(selector.properties)) {
				if (value instanceof VariableDbValue) {
					query = query.orderBy(value.name, direction)
				} else if (value instanceof DbOperator) {
					// Handle complex expressions in order by
					const op = value.operator
					const operators = value.operators

					if (isStringOperator(op)) {
						if (op === 'toUpperCase' || op === 'toLowerCase') {
							if (operators.length === 1 && operators[0] instanceof VariableDbValue) {
								const sqlFunc = op === 'toUpperCase' ? 'UPPER' : 'LOWER'
								query = query.orderBy(
									query.client.raw(`${sqlFunc}(??)`, [operators[0].name]),
									direction
								)
							}
						}
					}
				}
			}
		} else if (selector instanceof VariableDbValue) {
			query = query.orderBy(selector.name, direction)
		}

		return query
	}
}

export interface KnexQueryState<Input> {
	query: Knex.QueryBuilder
	tableName: string
}
/* TODO: engines
✅ Databases that do support something equivalent

Database	Function	Since Version	Notes
PostgreSQL	json_agg()	9.4 (2014)	Very strong JSON aggregation support.
MySQL	JSON_ARRAYAGG()	5.7 (2015)	Native JSON aggregation.
MariaDB	JSON_ARRAYAGG()	10.2.7 (2017)	Compatible with MySQL syntax.
SQL Server	FOR JSON PATH	2016	Different syntax but full JSON generation.
SQLite	json_group_array()	3.38.0 (Feb 2022)	Very recent addition! Not in many Linux distros yet.
*/
export function toKnexGroupBy<Input, Key extends LxValue, Result extends Record<string, LxValue>>(
	keySelector: DbObject<{ key: Key }>,
	resultSelector: (key: Key, items: Input[]) => Result
): (query: Knex.QueryBuilder) => Knex.QueryBuilder {
	return (query) => {
		// Get the column names from the key selector
		const keyProperty = keySelector.properties.key
		if (!(keyProperty instanceof VariableDbValue)) {
			throw new Error('Group by key must be a column name')
		}
		const columnName = keyProperty.name

		// Build the group by clause with basic aggregations
		return query
			.select(columnName)
			.select(query.client.raw('COUNT(*) as _count'))
			.select(query.client.raw('JSON_GROUP_ARRAY(??) as _values', [columnName]))
			.groupBy(columnName)
	}
}
