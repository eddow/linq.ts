import { mapObject } from './utils'

export type LxAtom = number | string | boolean | null
export type LxObject = { [key: string]: LxValue }
export type LxValue = LxAtom | LxObject
export interface DbTypeNumber {
	kind: 'number'
}
export interface DbTypeString {
	kind: 'string'
}
export interface DbTypeBoolean {
	kind: 'boolean'
}
export interface DbTypeNull {
	kind: 'null'
}
export interface DbTypeObject {
	kind: 'object'
	properties: { [key: string]: DbType }
}
/*
export interface DbTypeTuple {
	kind: 'tuple'
	items: DbType[]
}
export interface DbTypeArray {
	kind: 'array'
	items: DbType
}
*/
export type DbType = DbTypeNumber | DbTypeString | DbTypeBoolean | DbTypeNull | DbTypeObject
/*| DbTypeTuple
	| DbTypeArray*/
export abstract class DbValue {
	abstract type: DbType
}

// TODO: finish and use type inference + checking
export class DbObject<Input extends LxObject> extends DbValue {
	constructor(public readonly properties: AnalyzedObject<Input>) {
		super()
	}
	get type(): DbType {
		return {
			kind: 'object',
			properties: mapObject(this.properties, (value) => value.type),
		}
	}
}

export class TypeMismatchError extends Error {
	constructor(actual: string, expected: string[]) {
		super(`Type mismatch: expected ${expected.join('|')}, got ${actual}`)
	}
}

export class DbAtom<Input extends LxAtom> extends DbValue {
	constructor(public readonly value: Input) {
		super()
	}
	get type(): DbType {
		const type = this.value === null ? 'null' : typeof this.value
		if (['number', 'string', 'boolean', 'null'].includes(type)) {
			return {
				kind: type as 'number' | 'string' | 'boolean' | 'null',
			}
		}
		throw new TypeMismatchError(type, ['number', 'string', 'boolean', 'null'])
	}
}

export class DbVariable extends DbValue {
	public readonly type: DbType
	constructor(
		public readonly name: string,
		variableMap: Record<string, DbValue>
	) {
		super()
		// TODO: wire a real type environment from the query source schema so
		// column references carry their declared types. The parse entry points
		// only see raw lambdas (no schema), so unknown names fall back to
		// `null`: comparison/string operators ignore operand types, and
		// `??`/`?:` correctly propagate the fallback operand's type.
		this.type = variableMap[name]?.type ?? { kind: 'null' }
	}
}

export class OperandsMismatchError extends Error {
	constructor(expected: DbType[], actual: DbType[]) {
		super(`Operands mismatch: expected ${expected.join('|')}, got ${actual}`)
	}
}
export class DbOperator<Op extends string> extends DbValue {
	public readonly operands: (DbValue | DbObject<any>)[] //Parameters<DbOperation[Op]>
	constructor(
		public readonly operator: Op,
		...operands: (DbValue | DbObject<any>)[] /*Parameters<DbOperation[Op]>*/
	) {
		super()
		this.operands = operands
	}
	get type(): DbType {
		/* TODO: validate
		const expectedTypes = this.getExpectedTypes()
		const actualTypes = this.operands.map((op) => op?.type ?? 'null')

		if (!this.areTypesCompatible(expectedTypes, actualTypes)) {
			throw new OperandsMismatchError(expectedTypes, actualTypes)
		}*/

		return this.getResultType()
	}
	private getResultType(): DbType {
		switch (this.operator) {
			case '=':
			case '!=':
			case '<':
			case '>':
			case '<=':
			case '>=':
			case '&&':
			case '||':
			case '!':
			case 'contains':
			case 'startsWith':
			case 'endsWith':
			case 'isEmpty':
			case 'isNullOrEmpty':
			case 'isNull':
			case 'like':
			case 'isNotNull':
				return {
					kind: 'boolean',
				}
			case '+':
			case '*':
			case '-':
			case '/':
			case '%': {
				const kinds = this.operands.map((op) => (op as DbValue)?.type?.kind)
				if (this.operator === '+' && kinds.includes('string')) {
					return { kind: 'string' }
				}
				return {
					kind: 'number',
				}
			}
			case 'indexOf':
			case 'length':
				return {
					kind: 'number',
				}
			case 'substring':
			case 'toLowerCase':
			case 'toUpperCase':
			case 'trim':
			case 'concat':
			case 'replace':
				return {
					kind: 'string',
				}
			case '??':
			case '?:':
				return (
					this.operands[1]?.type ?? {
						kind: 'null',
					}
				)
			default:
				return {
					kind: 'number',
				}
		}
	}
}
export type AnalyzedObject<Input extends { [K in keyof Input]: LxValue }> = {
	[K in keyof Input]: DbValue
}

export const lxOperators = {
	comparison: ['>', '<', '>=', '<=', '=', '!='] as const,
	arithmetic: ['+', '-', '*', '/', '%'] as const,
	string: ['toUpperCase', 'toLowerCase', 'startsWith', 'endsWith', 'contains'] as const,
	booleanString: ['startsWith', 'endsWith', 'contains'] as const,
}
export type ComparisonOperator = (typeof lxOperators.comparison)[number]
export type ArithmeticOperator = (typeof lxOperators.arithmetic)[number]
export type StringOperator = (typeof lxOperators.string)[number]
export type BooleanStringOperator = (typeof lxOperators.booleanString)[number]

export function isComparisonOperator(op: string): op is ComparisonOperator {
	return lxOperators.comparison.includes(op as ComparisonOperator)
}

export function isArithmeticOperator(op: string): op is ArithmeticOperator {
	return lxOperators.arithmetic.includes(op as ArithmeticOperator)
}

export function isStringOperator(op: string): op is StringOperator {
	return lxOperators.string.includes(op as StringOperator)
}

export function isBooleanStringOperator(op: string): op is BooleanStringOperator {
	return lxOperators.booleanString.includes(op as BooleanStringOperator)
}
