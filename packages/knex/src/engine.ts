import {
	DbObject,
	DbOperator,
	type DbValue,
	DbAtom,
	type LxObject,
	type LxValue,
	DbVariable,
	isArithmeticOperator,
	isBooleanStringOperator,
	isComparisonOperator,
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
export interface SqlExpr {
	text: string
	bindings: unknown[]
}

function boolMarker(value: boolean): string {
	return value ? booleanMarkers.true : booleanMarkers.false
}

function combine(parts: SqlExpr[], sep: string): SqlExpr {
	return {
		text: parts.map((p) => p.text).join(sep),
		bindings: parts.flatMap((p) => p.bindings),
	}
}

function paren(e: SqlExpr): SqlExpr {
	return { text: `(${e.text})`, bindings: e.bindings }
}

/** CASE WHEN <cond> THEN <marker-true> ELSE <marker-false> END — the
 *  cross-dialect boolean encoding until native booleans land. */
function booleanCase(cond: SqlExpr): SqlExpr {
	return {
		text: `CASE WHEN ${cond.text} THEN ? ELSE ? END`,
		bindings: [...cond.bindings, boolMarker(true), boolMarker(false)],
	}
}

/**
 * Total translation of a `DbValue` AST to parameterized SQL.
 * Identifiers → `??`, values → `?`. Never interpolates a value.
 */
export function toKnexExpr(node: DbValue | DbObject<any>, whereMode = false): SqlExpr {
	if (node instanceof DbVariable) {
		return { text: '??', bindings: [node.name] }
	}

	if (node instanceof DbAtom) {
		return { text: '?', bindings: [node.value] }
	}

	if (node instanceof DbObject) {
		throw new Error('DbObject cannot be compiled to a scalar SQL expression')
	}

	if (node instanceof DbOperator) {
		const op = node.operator
		const operands = node.operands

		// --- comparison: =, !=, <, >, <=, >= (incl. column-vs-column, null) ---
		if (isComparisonOperator(op)) {
			if (operands.length !== 2) {
				throw new Error(`Comparison operator '${op}' requires exactly 2 operands`)
			}
			const [left, right] = operands as DbValue[]
			const l = toKnexExpr(left, whereMode)
			const r = toKnexExpr(right, whereMode)
			if (right instanceof DbAtom && right.value === null) {
				return { text: `${l.text} IS NULL`, bindings: l.bindings }
			}
			if (left instanceof DbAtom && left.value === null) {
				return { text: `${r.text} IS NULL`, bindings: r.bindings }
			}
			return combine([l, r], ` ${op} `)
		}

		// --- boolean: &&, ||, ! ---
		if (op === '&&' || op === '||') {
			if (operands.length < 2) {
				throw new Error(`Logical operator '${op}' requires at least 2 operands`)
			}
			const sep = op === '&&' ? ' AND ' : ' OR '
			return paren(combine((operands as DbValue[]).map((o) => toKnexExpr(o, whereMode)), sep))
		}
		if (op === '!') {
			if (operands.length !== 1) {
				throw new Error(`Operator '!' requires exactly 1 operand`)
			}
			const inner = toKnexExpr(operands[0] as DbValue, whereMode)
			return { text: `(NOT ${inner.text})`, bindings: inner.bindings }
		}

		// --- arithmetic: + - * / % (nested ok) ---
		if (isArithmeticOperator(op)) {
			if (operands.length !== 2) {
				throw new Error(`Arithmetic operator '${op}' requires exactly 2 operands`)
			}
			const [left, right] = operands as DbValue[]
			// `+` on a string operand is JS concatenation, not SQL addition.
			// Note: column types are usually unknown (null-kind) at this stage,
			// so a string *literal* on either side also selects concatenation.
			const isStringConcat =
				left.type.kind === 'string' ||
				right.type.kind === 'string' ||
				(left instanceof DbAtom && typeof left.value === 'string') ||
				(right instanceof DbAtom && typeof right.value === 'string')
			if (op === '+' && isStringConcat) {
				const l = toKnexExpr(left, whereMode)
				const r = toKnexExpr(right, whereMode)
				return combine([l, r], ' || ')
			}
			const l = toKnexExpr(left, whereMode)
			const r = toKnexExpr(right, whereMode)
			return paren(combine([l, r], ` ${op} `))
		}

		// --- null checks / coalesce / ternary ---
		if (op === 'isNull' || op === 'isNotNull') {
			if (operands.length !== 1) {
				throw new Error(`Operator '${op}' requires exactly 1 operand`)
			}
			const inner = toKnexExpr(operands[0] as DbValue, whereMode)
			const keyword = op === 'isNull' ? 'IS NULL' : 'IS NOT NULL'
			return { text: `(${inner.text} ${keyword})`, bindings: inner.bindings }
		}
		if (op === '??') {
			if (operands.length !== 2) {
				throw new Error(`Operator '??' requires exactly 2 operands`)
			}
			const parts = (operands as DbValue[]).map((o) => toKnexExpr(o, whereMode))
			return { text: `COALESCE(${parts[0].text}, ${parts[1].text})`, bindings: parts.flatMap((p) => p.bindings) }
		}
		if (op === '?:') {
			if (operands.length !== 3) {
				throw new Error(`Operator '?:' requires exactly 3 operands`)
			}
			const parts = (operands as DbValue[]).map((o) => toKnexExpr(o, whereMode))
			return {
				text: `(CASE WHEN ${parts[0].text} THEN ${parts[1].text} ELSE ${parts[2].text} END)`,
				bindings: parts.flatMap((p) => p.bindings),
			}
		}

		// --- string transforms → SQL functions ---
		if (op === 'toUpperCase' || op === 'toLowerCase') {
			if (operands.length !== 1) {
				throw new Error(`Operator '${op}' requires exactly 1 operand`)
			}
			const sqlFunc = op === 'toUpperCase' ? 'UPPER' : 'LOWER'
			const inner = toKnexExpr(operands[0] as DbValue, whereMode)
			return { text: `${sqlFunc}(${inner.text})`, bindings: inner.bindings }
		}
		if (op === 'trim') {
			if (operands.length !== 1) {
				throw new Error(`Operator 'trim' requires exactly 1 operand`)
			}
			const inner = toKnexExpr(operands[0] as DbValue, whereMode)
			return { text: `TRIM(${inner.text})`, bindings: inner.bindings }
		}
		if (op === 'length') {
			if (operands.length !== 1) {
				throw new Error(`Operator 'length' requires exactly 1 operand`)
			}
			const inner = toKnexExpr(operands[0] as DbValue, whereMode)
			return { text: `LENGTH(${inner.text})`, bindings: inner.bindings }
		}
		if (op === 'substring') {
			if (operands.length < 2 || operands.length > 3) {
				throw new Error(`Operator 'substring' requires 2 or 3 operands`)
			}
			const parts = (operands as DbValue[]).map((o) => toKnexExpr(o, whereMode))
			// JS substring is 0-based, SQL SUBSTR is 1-based: shift start by +1
			const length = parts[2] ? `, ${parts[2].text}` : ''
			return {
				text: `SUBSTR(${parts[0].text}, ${parts[1].text} + 1${length})`,
				bindings: parts.flatMap((p) => p.bindings),
			}
		}
		if (op === 'indexOf') {
			if (operands.length !== 2) {
				throw new Error(`Operator 'indexOf' requires exactly 2 operands`)
			}
			const parts = (operands as DbValue[]).map((o) => toKnexExpr(o, whereMode))
			// SQL INSTR is 1-based (0 = not found), JS indexOf is 0-based (-1)
			return {
				text: `(INSTR(${parts[0].text}, ${parts[1].text}) - 1)`,
				bindings: parts.flatMap((p) => p.bindings),
			}
		}
		if (op === 'replace') {
			if (operands.length !== 3) {
				throw new Error(`Operator 'replace' requires exactly 3 operands`)
			}
			const parts = (operands as DbValue[]).map((o) => toKnexExpr(o, whereMode))
			return {
				text: `REPLACE(${parts[0].text}, ${parts[1].text}, ${parts[2].text})`,
				bindings: parts.flatMap((p) => p.bindings),
			}
		}
		if (op === 'concat') {
			if (operands.length === 0) {
				throw new Error(`Operator 'concat' requires at least 1 operand`)
			}
			return combine((operands as DbValue[]).map((o) => toKnexExpr(o, whereMode)), ' || ')
		}

		// --- string predicates → boolean CASE in select, bare condition in WHERE ---
		if (isBooleanStringOperator(op)) {
			if (operands.length !== 2) {
				throw new Error(`String operator '${op}' requires exactly 2 operands`)
			}
			const [str, search] = operands as DbValue[]
			if (!(search instanceof DbAtom)) {
				throw new Error(
					`String operator '${op}' requires a literal search argument, got a column or expression`
				)
			}
			const s = toKnexExpr(str, whereMode)
			const cond: SqlExpr =
				op === 'contains'
					? { text: `INSTR(${s.text}, ?) > 0`, bindings: [...s.bindings, search.value] }
					: { text: `${s.text} LIKE ?`, bindings: [...s.bindings, likePattern(op, search.value)] }
			// In WHERE the bare condition filters rows; in select/order the
			// CASE wraps it so the boolean marker round-trips to true/false.
			return whereMode ? cond : booleanCase(cond)
		}
		if (op === 'isEmpty' || op === 'isNullOrEmpty' || op === 'like') {
			const inner = toKnexExpr(operands[0] as DbValue, whereMode)
			const cond: SqlExpr =
				op === 'isEmpty'
					? { text: `LENGTH(${inner.text}) = 0`, bindings: inner.bindings }
					: op === 'isNullOrEmpty'
						? {
								text: `(${inner.text} IS NULL OR LENGTH(${inner.text}) = 0)`,
								bindings: [...inner.bindings, ...inner.bindings],
							}
						: {
								text: `${inner.text} LIKE ?`,
								bindings: [...inner.bindings, (operands[1] as DbAtom<any>).value],
							}
			return whereMode ? cond : booleanCase(cond)
		}

		throw new Error(`Unsupported expression for Knex: '${op}'`)
	}

	throw new Error(`Unsupported predicate structure for Knex: ${JSON.stringify(node)}`)
}

function likePattern(op: string, search: unknown): string {
	if (typeof search !== 'string') {
		throw new Error(`String operator '${op}' requires a string literal search argument`)
	}
	if (op === 'startsWith') {
		return `${search}%`
	}
	if (op === 'endsWith') {
		return `%${search}`
	}
	return `%${search}%`
}

/** `select` of a boolean flag wraps it in the marker CASE so the value
 *  round-trips to true/false through `postProcessKnexQuery`. In WHERE
 *  position the bare condition is used instead (see `whereMode`). */

export function toKnexWhere(predicate: DbValue): (query: any) => any {
	return (query) => {
		const expr = toKnexExpr(predicate, true)
		return query.whereRaw(expr.text, expr.bindings)
	}
}

function isBooleanExpr(node: DbValue): boolean {
	return node.type.kind === 'boolean'
}

export function toKnexSelect(selector: DbValue | DbObject<any>): (query: any) => any {
	return (query) => {
		if (selector instanceof DbObject) {
			const selectObj: Record<string, any> = {}
			for (const [key, value] of Object.entries(selector.properties)) {
				// Boolean-typed expressions need the marker CASE or sqlite
				// returns 0/1 and postProcess can't map them back to bools.
				const expr = isBooleanExpr(value) ? booleanCase(toKnexExpr(value)) : toKnexExpr(value)
				selectObj[key] = query.client.raw(expr.text, expr.bindings)
			}
			return query.select(selectObj)
		}

		// Scalar selector (orderBy-style or single projection): wrap bools.
		const expr = isBooleanExpr(selector) ? booleanCase(toKnexExpr(selector)) : toKnexExpr(selector)
		return query.select(query.client.raw(expr.text, expr.bindings))
	}
}

export function toKnexOrderBy(
	selector: DbValue | DbObject<any>,
	direction: 'asc' | 'desc'
): (query: any) => any {
	return (query) => {
		if (selector instanceof DbObject) {
			for (const value of Object.values(selector.properties)) {
				const expr = toKnexExpr(value)
				query = query.orderByRaw(`${expr.text} ${direction}`, expr.bindings)
			}
		} else {
			const expr = toKnexExpr(selector)
			query = query.orderByRaw(`${expr.text} ${direction}`, expr.bindings)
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
	keySelector: DbValue,
	resultSelector: DbObject<Result>
): (query: Knex.QueryBuilder) => Knex.QueryBuilder {
	return (query) => {
		if (!(keySelector instanceof DbVariable)) {
			throw new Error(
				`Group by key must be a plain column (got ${keySelector.constructor.name}). ` +
					`Expression keys like Math.floor(age / 10) are not supported yet — group by a column instead.`
			)
		}
		const keyColumn = keySelector.name

		const selects: string[] = []
		const bindings: unknown[] = []
		for (const [alias, value] of Object.entries(resultSelector.properties)) {
			// Bare `key` in the result → the group column, aliased as requested.
			if (value instanceof DbVariable && value.name === '__key') {
				selects.push('?? as ??')
				bindings.push(keyColumn, alias)
				continue
			}
			// `key.<col>` — only valid when it IS the key column.
			if (value instanceof DbVariable && value.name.startsWith('__key.')) {
				const col = value.name.slice('__key.'.length)
				if (col !== keyColumn) {
					throw new Error(
						`Unsupported group key reference '${col}': the key is column '${keyColumn}'.`
					)
				}
				selects.push('?? as ??')
				bindings.push(keyColumn, alias)
				continue
			}
			// `items.count()` → COUNT(*); `items.sum/avg/min/max(sel)` → AGG(expr).
			if (value instanceof DbOperator) {
				const op = value.operator
				if (op === '__count') {
					selects.push('COUNT(*) as ??')
					bindings.push(alias)
					continue
				}
				if (op === '__sum' || op === '__avg' || op === '__min' || op === '__max') {
					const sqlAgg: Record<string, string> = { __sum: 'SUM', __avg: 'AVG', __min: 'MIN', __max: 'MAX' }
					const inner = toKnexExpr(value.operands[0] as DbValue)
					selects.push(`${sqlAgg[op]}(${inner.text}) as ??`)
					bindings.push(...inner.bindings, alias)
					continue
				}
			}
			// Non-aggregate projections must reference the key.
			if (value instanceof DbVariable && value.name === keyColumn) {
				selects.push('?? as ??')
				bindings.push(keyColumn, alias)
				continue
			}
			throw new Error(
				`Unsupported groupBy projection '${alias}': only the key column and items.count/sum/avg/min/max are supported.`
			)
		}

		// Knex `.select(raw)` replaces prior selects but keeps where/order
		// clauses; `.groupBy` on the key column groups correctly.
		return query.groupBy(keyColumn).select(query.client.raw(selects.join(', '), bindings))
	}
}
