export type LxAtom = number | string | boolean
export class DbSetValue<T extends null | LxAtom> {}
export type LxValue = null | LxAtom | DbSetValue<null | LxAtom>
export class DbValue<T extends LxValue> {}
export class GivenDbValue<T extends LxValue> extends DbValue<T> {
	constructor(public readonly value: T) {
		super()
	}
}

export class VariableDbValue<T extends LxValue> extends DbValue<T> {
	constructor(public readonly name: string) {
		super()
	}
}

export interface DbOperation {
	'=='<T extends number | string | boolean>(...ops: DbValue<T>[]): boolean
	'!='<T extends number | string | boolean>(...ops: DbValue<T>[]): boolean
	'<'<T extends number | string | boolean>(...ops: DbValue<T>[]): boolean
	'>'<T extends number | string | boolean>(...ops: DbValue<T>[]): boolean
	'<='<T extends number | string | boolean>(...ops: DbValue<T>[]): boolean
	'>='<T extends number | string | boolean>(...ops: DbValue<T>[]): boolean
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

	'??'<T extends LxAtom>(op1: DbValue<T | null>, op2: DbValue<T>): T
	'?:'<T extends LxAtom>(op1: DbValue<boolean>, op2: DbValue<T>, op3: DbValue<T>): T
	isNull<T extends LxAtom>(op: DbValue<T | null>): boolean
	isNotNull<T extends LxAtom>(op: DbValue<T | null>): boolean

	//	in<T extends null | LxAtom>(op: DbValue<T>, set: DbSetValue<T>): boolean
}

export class DbOperator<T extends keyof DbOperation> extends DbValue<ReturnType<DbOperation[T]>> {
	public readonly operators: Parameters<DbOperation[T]>
	constructor(
		public readonly operator: T,
		...ops: Parameters<DbOperation[T]>
	) {
		super()
		this.operators = ops
	}
}
export type AnalyzedObject<T extends Record<string, LxValue>> = {
	[K in keyof T]: DbValue<T[K]>
}
export class DbObject<T extends Record<string, LxValue>> {
	constructor(public readonly properties: AnalyzedObject<T>) {}
}
