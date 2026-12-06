import {
	DbAtom,
	DbObject,
	DbOperator,
	type DbValue,
	DbVariable,
	stableKey,
} from '@linq.ts/core/provide'
import { compareValues, fieldValue } from './keyrange'

export function evalDbValue(node: DbValue | DbObject<unknown>, row: unknown): unknown {
	if (node instanceof DbVariable) {
		if (node.name.startsWith('__outer.')) return fieldValue(row, node.name.slice(8))
		if (node.name.startsWith('__inner.')) return fieldValue(row, node.name.slice(8))
		if (node.name.startsWith('__'))
			throw new Error(`Unsupported scoped column '${node.name}' outside a join`)
		return fieldValue(row, node.name)
	}
	if (node instanceof DbAtom) return node.value
	if (node instanceof DbObject) {
		const out: Record<string, unknown> = {}
		for (const [k, v] of Object.entries(node.properties)) out[k] = evalDbValue(v as DbValue, row)
		return out
	}
	if (node instanceof DbOperator) {
		const ops = node.operands as DbValue[]
		const vals = ops.map((o) => evalDbValue(o, row))
		switch (node.operator) {
			case '=':
				return vals.every((v, i) => i === 0 || stableKey(v) === stableKey(vals[0]))
			case '!=':
				return stableKey(vals[0]) !== stableKey(vals[1])
			case '<':
				return compareValues(vals[0], vals[1]) < 0
			case '>':
				return compareValues(vals[0], vals[1]) > 0
			case '<=':
				return compareValues(vals[0], vals[1]) <= 0
			case '>=':
				return compareValues(vals[0], vals[1]) >= 0
			case '&&':
				return vals.every((v) => v)
			case '||':
				return vals.some((v) => v)
			case '!':
				return !vals[0]
			case '+':
				return typeof vals[0] === 'string' || typeof vals[1] === 'string'
					? String(vals[0]) + String(vals[1])
					: (vals[0] as number) + (vals[1] as number)
			case '-':
				return (vals[0] as number) - (vals[1] as number)
			case '*':
				return (vals[0] as number) * (vals[1] as number)
			case '/':
				return (vals[0] as number) / (vals[1] as number)
			case '%':
				return (vals[0] as number) % (vals[1] as number)
			case '??':
				return vals[0] ?? vals[1]
			case '?:':
				return vals[0] ? vals[1] : vals[2]
			case 'isNull':
				return vals[0] == null
			case 'isNotNull':
				return vals[0] != null
			case 'contains':
				return String(vals[0]).includes(String(vals[1]))
			case 'startsWith':
				return String(vals[0]).startsWith(String(vals[1]))
			case 'endsWith':
				return String(vals[0]).endsWith(String(vals[1]))
			case 'toUpperCase':
				return String(vals[0]).toUpperCase()
			case 'toLowerCase':
				return String(vals[0]).toLowerCase()
			case 'trim':
				return String(vals[0]).trim()
			case 'length':
				return String(vals[0]).length
			case 'substring':
				return vals[2] === undefined
					? String(vals[0]).substring(vals[1] as number)
					: String(vals[0]).substring(vals[1] as number, (vals[1] as number) + (vals[2] as number))
			case 'indexOf':
				return String(vals[0]).indexOf(String(vals[1]))
			case 'replace':
				return String(vals[0]).replace(String(vals[1]), String(vals[2]))
			case 'concat':
				return vals.map((v) => String(v)).join('')
			case 'floor':
				return Math.floor(vals[0] as number)
			case 'ceil':
				return Math.ceil(vals[0] as number)
			case 'round':
				return Math.round(vals[0] as number)
			case 'abs':
				return Math.abs(vals[0] as number)
			case 'isEmpty':
				return String(vals[0]).length === 0
			case 'isNullOrEmpty': {
				const v = vals[0]
				return v == null || String(v).length === 0
			}
			case 'like': {
				const p = String(vals[1]).replace(/%/g, '.*').replace(/_/g, '.')
				return new RegExp(`^${p}$`).test(String(vals[0]))
			}
			default:
				throw new Error(`Unsupported expression for IndexedDB: '${node.operator}'`)
		}
	}
	throw new Error('Unsupported predicate structure for IndexedDB')
}
export function evalPredicate(parsed: DbValue, row: unknown): boolean {
	return evalDbValue(parsed, row) as boolean
}
