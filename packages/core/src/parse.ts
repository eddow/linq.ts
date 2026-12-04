import { type Expression, type Literal, parse } from 'acorn'
import { type AnalyzedObject, DbObject, type DbValue, DbVariable } from './lx-types'
import { parseExpression, parseLambdaBody, toDbValue } from './nodes'
import type { SyncQuerySource } from './query'

export function parseObject<Entry, Output>(selector: (entry: Entry) => Output): DbObject<Output> {
	const source = selector.toString()
	const ast = parse(source, { ecmaVersion: 2020 })

	// Find the function body, supporting both arrow and regular functions
	let functionNode = ast.body[0] as any
	while (functionNode.type === 'ExpressionStatement') {
		functionNode = functionNode.expression
	}
	if (
		functionNode.type !== 'FunctionDeclaration' &&
		functionNode.type !== 'ArrowFunctionExpression'
	) {
		throw new Error('Expected a function or arrow function')
	}

	// Extract the actual expression from the function body
	const expr = functionNode.body
	const properties: Record<string, DbValue> = {}

	for (const prop of expr.properties) {
		if (prop.type === 'Property') {
			const key =
				prop.key.type === 'Identifier' ? prop.key.name : String((prop.key as Literal).value)
			const value = toDbValue(parseExpression(prop.value as Expression), {})
			properties[key] = value
		}
		// Skip spread elements and method definitions as they're not supported in our object literals
	}

	return new DbObject<Output>(properties as AnalyzedObject<Output>)
}

export function parsePredicate<Entry>(predicate: (entry: Entry) => boolean): DbValue {
	const source = predicate.toString()
	const ast = parse(source, { ecmaVersion: 2020 })

	// Find the function body, supporting both arrow and regular functions
	let functionNode = ast.body[0] as any
	while (functionNode.type === 'ExpressionStatement') {
		functionNode = functionNode.expression
	}
	if (
		functionNode.type !== 'FunctionDeclaration' &&
		functionNode.type !== 'ArrowFunctionExpression'
	) {
		throw new Error('Expected a function or arrow function')
	}

	// Extract the actual expression from the function body
	const body = functionNode.body
	if (body.type === 'BlockStatement') {
		// For block statements, get the first statement
		const statement = body.body[0]
		if (statement.type === 'ExpressionStatement') {
			return toDbValue(parseExpression(statement.expression), {})
		}
		throw new Error('Expected an expression statement in the function body')
	}

	// For arrow functions with implicit return, the body is already the expression
	return toDbValue(parseExpression(body), {})
}

/**
 * Scope a lambda parameter to a join side: `parseValue(u => u.dept, 'outer')`
 * compiles `u.dept` to `__outer.dept` so the engine can qualify it with the
 * outer table alias. Unscoped (default) behavior is unchanged.
 */
export type ParseScope = 'outer' | 'inner'

function scopeSentinel(scope: ParseScope): DbVariable {
	return new DbVariable(scope === 'outer' ? '__outer' : '__inner', {})
}

export function parseValue<Entry, Output>(
	selector: (entry: Entry) => Output,
	scope?: ParseScope
): DbValue {
	const source = selector.toString()
	const ast = parse(source, { ecmaVersion: 2020 })

	// Find the function body, supporting both arrow and regular functions
	let functionNode = ast.body[0] as any
	while (functionNode.type === 'ExpressionStatement') {
		functionNode = functionNode.expression
	}
	if (
		functionNode.type !== 'FunctionDeclaration' &&
		functionNode.type !== 'ArrowFunctionExpression'
	) {
		throw new Error('Expected a function or arrow function')
	}

	// Map the lambda parameter to the join-side sentinel so member
	// expressions compile scope-qualified (`__outer.dept`).
	const params = functionNode.params
	const variableMap: Record<string, DbValue> =
		scope !== undefined && params.length === 1 && params[0].type === 'Identifier'
			? { [params[0].name]: scopeSentinel(scope) }
			: {}

	// Extract the actual expression from the function body
	const body = functionNode.body
	if (body.type === 'BlockStatement') {
		// For block statements, get the first statement
		const statement = body.body[0]
		if (statement.type === 'ReturnStatement') {
			return toDbValue(parseExpression(statement.argument as Expression, variableMap), {})
		}
		throw new Error('Expected a return statement in the function body')
	}

	// For arrow functions with implicit return, the body is already the expression
	return toDbValue(parseExpression(body as Expression, variableMap), {})
}

export function parseJoinResult<Outer, Inner, Result>(
	result: (outer: Outer, inner: Inner | null) => Result
): DbObject<Result> {
	const source = result.toString()
	const ast = parse(source, { ecmaVersion: 2020 })

	// Find the function body, supporting both arrow and regular functions
	let functionNode = ast.body[0] as any
	while (functionNode.type === 'ExpressionStatement') {
		functionNode = functionNode.expression
	}
	if (
		functionNode.type !== 'FunctionDeclaration' &&
		functionNode.type !== 'ArrowFunctionExpression'
	) {
		throw new Error('Expected a function or arrow function')
	}

	// Get the function parameters
	const params = functionNode.params
	if (params.length !== 2) {
		throw new Error('Expected exactly two parameters: outer and inner')
	}

	const outerParam = params[0]
	const innerParam = params[1]

	if (outerParam.type !== 'Identifier' || innerParam.type !== 'Identifier') {
		throw new Error('Parameters must be identifiers')
	}

	// `o` → `__outer.*`, `i` → `__inner.*` so the engine can qualify each
	// column with its table alias (see engine.ts join compiler).
	const joinVarMap: Record<string, DbValue> = {
		[outerParam.name]: new DbVariable('__outer', {}),
		[innerParam.name]: new DbVariable('__inner', {}),
	}

	// Extract the actual expression from the function body
	const body = functionNode.body
	const expr =
		body.type === 'BlockStatement'
			? (() => {
					const ret = body.body.find((s: any) => s.type === 'ReturnStatement')
					if (!ret?.argument) {
						throw new Error('Expected a return statement in the function body')
					}
					return ret.argument
				})()
			: body
	const properties: Record<string, DbValue> = {}

	for (const prop of expr.properties) {
		if (prop.type === 'Property') {
			const key =
				prop.key.type === 'Identifier' ? prop.key.name : String((prop.key as Literal).value)

			// Parse the value expression, replacing references to outer/inner parameters
			const valueExpr = prop.value as Expression
			const parsedValue = toDbValue(parseExpression(valueExpr, joinVarMap), {})

			properties[key] = parsedValue
		}
		// Skip spread elements and method definitions as they're not supported in our object literals
	}

	return new DbObject<Result>(properties as AnalyzedObject<Result>)
}

export function parseGroupResult<Entry, Key, Result>(
	resultSelector: (key: Key, entries: SyncQuerySource<Entry>) => Result
): DbObject<Result> {
	const source = resultSelector.toString()
	const ast = parse(source, { ecmaVersion: 2020 })

	// Find the function body, supporting both arrow and regular functions
	let functionNode = ast.body[0] as any
	while (functionNode.type === 'ExpressionStatement') {
		functionNode = functionNode.expression
	}
	if (
		functionNode.type !== 'FunctionDeclaration' &&
		functionNode.type !== 'ArrowFunctionExpression'
	) {
		throw new Error('Expected a function or arrow function')
	}

	// Get the function parameters
	const params = functionNode.params
	if (params.length !== 2) {
		throw new Error('Expected exactly two parameters: key and entries')
	}

	const keyParam = params[0]
	const itemsParam = params[1]

	if (keyParam.type !== 'Identifier' || itemsParam.type !== 'Identifier') {
		throw new Error('Parameters must be identifiers')
	}

	// Extract the actual expression from the function body
	const expr = functionNode.body
	const properties: Record<string, DbValue> = {}

	// `key` → group key, `entries` → aggregate sentinel (see nodes.ts capture).
	const groupVarMap: Record<string, DbValue> = {
		[keyParam.name]: new DbVariable('__key', {}),
		[itemsParam.name]: new DbVariable('__items', {}),
	}

	for (const prop of expr.properties) {
		if (prop.type === 'Property') {
			const key =
				prop.key.type === 'Identifier' ? prop.key.name : String((prop.key as Literal).value)

			// Parse the value expression, replacing references to key and entries parameters
			const valueExpr = prop.value as Expression
			const parsedValue = toDbValue(parseExpression(valueExpr, groupVarMap), {})

			properties[key] = parsedValue
		}
		// Skip spread elements and method definitions as they're not supported in our object literals
	}

	return new DbObject<Result>(properties as AnalyzedObject<Result>)
}

export function parseGroupJoinResult<Outer, Inner, Result>(
	result: (outer: Outer, group: SyncQuerySource<Inner>) => Result
): DbObject<Result> {
	const source = result.toString()
	const ast = parse(source, { ecmaVersion: 2020 })
	let functionNode = ast.body[0] as any
	while (functionNode.type === 'ExpressionStatement') {
		functionNode = functionNode.expression
	}
	if (
		functionNode.type !== 'FunctionDeclaration' &&
		functionNode.type !== 'ArrowFunctionExpression'
	) {
		throw new Error('Expected a function or arrow function')
	}
	const params = functionNode.params
	if (params.length !== 2) {
		throw new Error('Expected exactly two parameters: outer and group')
	}
	const outerParam = params[0]
	const groupParam = params[1]
	if (outerParam.type !== 'Identifier' || groupParam.type !== 'Identifier') {
		throw new Error('Parameters must be identifiers')
	}
	// `o` → `__outer.*`, `g` → `__items` group sentinel (aggregates only).
	const joinVarMap: Record<string, DbValue> = {
		[outerParam.name]: new DbVariable('__outer', {}),
		[groupParam.name]: new DbVariable('__items', {}),
	}
	const body = functionNode.body
	const expr =
		body.type === 'BlockStatement'
			? (() => {
					const ret = body.body.find((s: any) => s.type === 'ReturnStatement')
					if (!ret?.argument) {
						throw new Error('Expected a return statement in the function body')
					}
					return ret.argument
				})()
			: body
	const properties: Record<string, DbValue> = {}
	for (const prop of expr.properties) {
		if (prop.type === 'Property') {
			const key =
				prop.key.type === 'Identifier' ? prop.key.name : String((prop.key as Literal).value)
			const valueExpr = prop.value as Expression
			properties[key] = toDbValue(parseExpression(valueExpr, joinVarMap), {})
		}
	}
	return new DbObject<Result>(properties as AnalyzedObject<Result>)
}

/** Parse a scalar (non-object) selector: `u => u.age + 1` or `u => ({...})` leaves. */
export function parseScalarLambda<Entry, Output>(selector: (entry: Entry) => Output): DbValue {
	const source = selector.toString()
	const ast = parse(source, { ecmaVersion: 2020 })
	let fn = ast.body[0] as any
	while (fn.type === 'ExpressionStatement') fn = fn.expression
	if (fn.type !== 'FunctionDeclaration' && fn.type !== 'ArrowFunctionExpression')
		throw new Error('Expected a function or arrow function')
	const params = fn.params
	const variableMap: Record<string, DbValue> = {}
	if (params.length === 1 && params[0].type === 'Identifier')
		variableMap[params[0].name] = new DbVariable(params[0].name, {})
	const body = fn.body
	const expr: Expression =
		body.type === 'BlockStatement'
			? (() => {
					const ret = body.body.find((s: any) => s.type === 'ReturnStatement')
					if (!ret?.argument) throw new Error('Expected a return statement')
					return ret.argument as Expression
				})()
			: (body as Expression)
	return toDbValue(parseExpression(expr, variableMap), {})
}

export function parseUpToTwoParams(arg: any, what: string): { params: string[]; body: Expression } {
	if (arg?.type !== 'ArrowFunctionExpression' && arg?.type !== 'FunctionExpression')
		throw new Error(`Unsupported call: '${what}' takes a (entry[, index]) => ... selector`)
	if (
		arg.params.length < 1 ||
		arg.params.length > 2 ||
		!arg.params.every((x: any) => x.type === 'Identifier')
	)
		throw new Error(`Unsupported call: '${what}' selector must take one or two parameters`)
	return { params: arg.params.map((x: any) => x.name as string), body: parseLambdaBody(arg, what) }
}
