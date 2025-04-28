export type LxAtom = number | string | boolean
export class DbSetValue<Input extends null | LxAtom> {}
export type LxValue = null | LxAtom | DbSetValue<null | LxAtom>
export class DbValue<Input extends LxValue> {}
export class GivenDbValue<Input extends LxValue> extends DbValue<Input> {
	constructor(public readonly value: Input) {
		super()
	}
}

export class VariableDbValue<Input extends LxValue> extends DbValue<Input> {
	constructor(public readonly name: string) {
		super()
	}
}

export interface DbOperation {
	'=='<Input extends number | string | boolean>(...ops: DbValue<Input>[]): boolean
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

export class DbOperator<Op extends keyof DbOperation> extends DbValue<ReturnType<DbOperation[Op]>> {
	public readonly operators: Parameters<DbOperation[Op]>
	constructor(
		public readonly operator: Op,
		...ops: Parameters<DbOperation[Op]>
	) {
		super()
		this.operators = ops
	}
}
export type AnalyzedObject<Input extends { [K in keyof Input]: LxValue }> = {
	[K in keyof Input]: DbValue<Input[K]>
}
export class DbObject<Input extends { [K in keyof Input]: LxValue }> {
	constructor(public readonly properties: AnalyzedObject<Input>) {}
}

// Operator type constants
export const COMPARISON_OPERATORS = ['>', '<', '>=', '<=', '==', '!='] as const
export const ARITHMETIC_OPERATORS = ['+', '-', '*', '/', '%'] as const
export const STRING_OPERATORS = [
	'toUpperCase',
	'toLowerCase',
	'startsWith',
	'endsWith',
	'contains',
] as const
export const BOOLEAN_STRING_OPERATORS = ['startsWith', 'endsWith', 'contains'] as const

export type ComparisonOperator = (typeof COMPARISON_OPERATORS)[number]
export type ArithmeticOperator = (typeof ARITHMETIC_OPERATORS)[number]
export type StringOperator = (typeof STRING_OPERATORS)[number]
export type BooleanStringOperator = (typeof BOOLEAN_STRING_OPERATORS)[number]

export function isComparisonOperator(op: string): op is ComparisonOperator {
	return COMPARISON_OPERATORS.includes(op as ComparisonOperator)
}

export function isArithmeticOperator(op: string): op is ArithmeticOperator {
	return ARITHMETIC_OPERATORS.includes(op as ArithmeticOperator)
}

export function isStringOperator(op: string): op is StringOperator {
	return STRING_OPERATORS.includes(op as StringOperator)
}

export function isBooleanStringOperator(op: string): op is BooleanStringOperator {
	return BOOLEAN_STRING_OPERATORS.includes(op as BooleanStringOperator)
}
