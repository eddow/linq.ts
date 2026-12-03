import {
	DbObject,
	DbOperator,
	type DbValue,
	GivenDbValue,
	type LxObject,
	type LxValue,
	VariableDbValue,
	isArithmeticOperator,
	isBooleanStringOperator,
	isComparisonOperator,
	isStringOperator,
} from '@linq.ts/core/provide'
import type { Knex } from 'knex'

// Private Use Area characters boolean markers
const booleanMarkers = { false: '\uEE10', true: '\uEE11' }
const usedMarkers = { '\uEE10': false, '\uEE11': true }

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
			const operands = predicate.operands

			if (operands.length === 0) {
				throw new Error('Operator requires at least one operand')
			}

			// Handle logical operands (AND, OR)
			if (op === '&&') {
				return query.where((q: any) => {
					for (const operator of operands) {
						q.andWhere(toKnexWhere(operator as DbValue<boolean>)(q))
					}
				})
			}

			if (op === '||') {
				return query.where((q: any) => {
					for (const operator of operands) {
						q.orWhere(toKnexWhere(operator as DbValue<boolean>)(q))
					}
				})
			}

			// Handle comparison operands
			if (isComparisonOperator(op)) {
				if (operands.length === 2) {
					const [left, right] = operands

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

			// Handle arithmetic operands
			if (isArithmeticOperator(op)) {
				if (operands.length === 2) {
					const [left, right] = operands
					if (left instanceof VariableDbValue && right instanceof GivenDbValue) {
						return query.whereRaw(`?? ${op} ?`, [left.name, right.value])
					}
				}
			}

			// Handle string operations
			if (isStringOperator(op)) {
				if (isBooleanStringOperator(op)) {
					if (operands.length === 2) {
						const [str, search] = operands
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

		throw new Error(`Unsupported predicate structure for Knex: ${JSON.stringify(predicate)}`)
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
					const operands = value.operands

					if (isStringOperator(op)) {
						if (op === 'toUpperCase' || op === 'toLowerCase') {
							if (operands.length === 1 && operands[0] instanceof VariableDbValue) {
								const sqlFunc = op === 'toUpperCase' ? 'UPPER' : 'LOWER'
								selectObj[key] = query.client.raw(`${sqlFunc}(??)`, [operands[0].name])
							}
						} else if (isBooleanStringOperator(op)) {
							if (operands.length === 2) {
								const [str, search] = operands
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
						if (operands.length === 2) {
							const [left, right] = operands
							if (left instanceof VariableDbValue && right instanceof GivenDbValue) {
								selectObj[key] = query.client.raw(`?? ${op} ?`, [left.name, right.value])
							}
						}
					} else if (isComparisonOperator(op)) {
						if (operands.length === 2) {
							const [left, right] = operands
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
			const operands = selector.operands

			if (isStringOperator(op)) {
				if (op === 'toUpperCase' || op === 'toLowerCase') {
					if (operands.length === 1 && operands[0] instanceof VariableDbValue) {
						const sqlFunc = op === 'toUpperCase' ? 'UPPER' : 'LOWER'
						return query.select(query.client.raw(`${sqlFunc}(??)`, [operands[0].name]))
					}
				}
			} else if (isArithmeticOperator(op)) {
				if (operands.length === 2) {
					const [left, right] = operands
					if (left instanceof VariableDbValue && right instanceof GivenDbValue) {
						return query.select(query.client.raw(`?? ${op} ?`, [left.name, right.value]))
					}
				}
			} else if (isComparisonOperator(op)) {
				if (operands.length === 2) {
					const [left, right] = operands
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
					const operands = value.operands

					if (isStringOperator(op)) {
						if (op === 'toUpperCase' || op === 'toLowerCase') {
							if (operands.length === 1 && operands[0] instanceof VariableDbValue) {
								const sqlFunc = op === 'toUpperCase' ? 'UPPER' : 'LOWER'
								query = query.orderBy(
									query.client.raw(`${sqlFunc}(??)`, [operands[0].name]),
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
export function toKnexGroupBy<Input, Key extends LxValue, Result extends LxObject>(
	keySelector: DbValue<{ key: Key }>,
	resultSelector: DbObject<Result>
): (query: Knex.QueryBuilder) => Knex.QueryBuilder {
	const select = toKnexSelect(resultSelector)
	return (query) => {
		if (!(keySelector instanceof VariableDbValue)) {
			throw new Error('Group by key must be a column name')
		}
		const columnName = keySelector.name

		// Build the group by clause with basic aggregations
		return select(query.groupBy(columnName))
	}
}
