export type LxAtom = number | string | boolean
export type LxObject = { [key: string]: LxValue }
export type LxValue = null | LxAtom
export type DbType = 'number' | 'string' | 'boolean' | 'null' | { [key: string]: DbType }
export abstract class DbValue<Input extends LxValue | LxObject> {
	abstract type: DbType
}

// TODO: finish and use type inference + checking
export class DbObject<Input extends LxObject> extends DbValue<Input> {
	constructor(public readonly properties: AnalyzedObject<Input>) {
		super()
	}
	get type(): DbType {
		return 'null' //TODO
	}
}

export class TypeMismatchError extends Error {
	constructor(actual: DbType, expected: DbType[]) {
		super(`Type mismatch: expected ${expected.join('|')}, got ${actual}`)
	}
}

function typed(type: string | DbType, ...types: DbType[]) {
	const asDbType = typeof type === 'string' ? (type as DbType) : type
	if (!types.includes(asDbType)) {
		throw new TypeMismatchError(asDbType, types)
	}
	return asDbType
}

export class GivenDbValue<Input extends LxValue> extends DbValue<Input> {
	constructor(public readonly value: Input) {
		super()
	}
	get type(): DbType {
		return typed(typeof this.value, 'number', 'string', 'boolean', 'null')
	}
}

export class VariableDbValue<Input extends LxValue> extends DbValue<Input> {
	public readonly type: DbType
	constructor(
		public readonly name: string,
		variableMap: Record<string, DbValue<any>>
	) {
		super()
		this.type = variableMap[name].type
	}
}

export interface DbOperation {
	'='<Input extends number | string | boolean>(...ops: DbValue<Input>[]): boolean
	'!='<Input extends number | string | boolean>(...ops: DbValue<Input>[]): boolean
	'<'<Input extends number | string | boolean>(...ops: DbValue<Input>[]): boolean
	'>'<Input extends number | string | boolean>(...ops: DbValue<Input>[]): boolean
	'<='<Input extends number | string | boolean>(...ops: DbValue<Input>[]): boolean
	'>='<Input extends number | string | boolean>(...ops: DbValue<Input>[]): boolean
	'&&'(...ops: DbValue<boolean>[]): boolean
	'||'(...ops: DbValue<boolean>[]): boolean

	'+'(...ops: DbValue<number>[]): number
	'*'(...ops: DbValue<number>[]): number
	'-'(op1: DbValue<number>, op2?: DbValue<number>): number
	'!'(op: DbValue<boolean>): boolean
	'/'(op1: DbValue<number>, op2: DbValue<number>): number
	'%'(op1: DbValue<number>, op2: DbValue<number>): number
	contains(str: DbValue<string>, search: DbValue<string>): boolean
	startsWith(str: DbValue<string>, search: DbValue<string>): boolean
	endsWith(str: DbValue<string>, search: DbValue<string>): boolean
	indexOf(str: DbValue<string>, search: DbValue<string>): number
	substring(str: DbValue<string>, start: DbValue<number>, length?: DbValue<number>): string
	toLowerCase(str: DbValue<string>): string
	toUpperCase(str: DbValue<string>): string
	trim(str: DbValue<string>): string
	concat(...strs: DbValue<string>[]): string
	replace(str: DbValue<string>, search: DbValue<string>, replace: DbValue<string>): string
	length(str: DbValue<string>): number
	isEmpty(str: DbValue<string>): boolean
	isNullOrEmpty(str: DbValue<string>): boolean

	abs(op: DbValue<number>): number
	acos(op: DbValue<number>): number
	asin(op: DbValue<number>): number
	atan(op: DbValue<number>): number
	atan2(op1: DbValue<number>, op2: DbValue<number>): number
	ceil(op: DbValue<number>): number
	cos(op: DbValue<number>): number
	exp(op: DbValue<number>): number
	floor(op: DbValue<number>): number
	log(op: DbValue<number>): number
	max(...ops: DbValue<number>[]): number
	min(...ops: DbValue<number>[]): number
	pow(op1: DbValue<number>, op2: DbValue<number>): number
	round(op: DbValue<number>): number
	sin(op: DbValue<number>): number
	sqrt(op: DbValue<number>): number
	tan(op: DbValue<number>): number

	'??'<Input extends LxAtom>(op1: DbValue<Input | null>, op2: DbValue<Input>): Input
	'?:'<Input extends LxAtom>(op1: DbValue<boolean>, op2: DbValue<Input>, op3: DbValue<Input>): Input
	isNull<Input extends LxAtom>(op: DbValue<Input | null>): boolean
	isNotNull<Input extends LxAtom>(op: DbValue<Input | null>): boolean

	// in<Input extends null | LxAtom>(op: DbValue<Input>, set: DbSetValue<Input>): boolean
	// like(op: DbValue<string>, pattern: DbValue<string>): boolean
}
export class OperandsMismatchError extends Error {
	constructor(expected: DbType[], actual: DbType[]) {
		super(`Operands mismatch: expected ${expected.join('|')}, got ${actual}`)
	}
}
export class DbOperator<Op extends keyof DbOperation> extends DbValue<ReturnType<DbOperation[Op]>> {
	public readonly operands: (DbValue<any> | DbObject<any>)[] //Parameters<DbOperation[Op]>
	constructor(
		public readonly operator: Op,
		...operands: (DbValue<any> | DbObject<any>)[] /*Parameters<DbOperation[Op]>*/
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
			case 'isNotNull':
				return 'boolean'
			case '+':
			case '*':
			case '-':
			case '/':
			case '%':
			case 'indexOf':
			case 'length':
				return 'number'
			case 'substring':
			case 'toLowerCase':
			case 'toUpperCase':
			case 'trim':
			case 'concat':
			case 'replace':
				return 'string'
			case '??':
			case '?:':
				return this.operands[1]?.type ?? 'null'
			default:
				return 'number'
		}
	}
}
export type AnalyzedObject<Input extends { [K in keyof Input]: LxValue }> = {
	[K in keyof Input]: DbValue<Input[K]>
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
