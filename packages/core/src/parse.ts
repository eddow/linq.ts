import { type Expression, type Literal, parse } from 'acorn'
import {
	type AnalyzedObject,
	DbObject,
	DbVariable,
	type DbValue,
	type LxObject,
	type LxValue,
} from './lx-types'
import { parseExpression, toDbValue } from './nodes'
import type { SubQuerySource } from './query'

export function parseObject<
	Input extends { [K in keyof Input]: LxValue },
	Output extends Record<string, LxValue>,
>(selector: (item: Input) => Output): DbObject<Output> {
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

export function parsePredicate<Input extends { [K in keyof Input]: LxValue }>(
	predicate: (item: Input) => boolean
): DbValue {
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

export function parseValue<Input extends { [K in keyof Input]: LxValue }, Output extends LxValue>(
	selector: (item: Input) => Output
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

	// Extract the actual expression from the function body
	const body = functionNode.body
	if (body.type === 'BlockStatement') {
		// For block statements, get the first statement
		const statement = body.body[0]
		if (statement.type === 'ReturnStatement') {
			return toDbValue(parseExpression(statement.argument as Expression), {})
		}
		throw new Error('Expected a return statement in the function body')
	}

	// For arrow functions with implicit return, the body is already the expression
	return toDbValue(parseExpression(body as Expression), {})
}

export function parseGroupResult<
	Input extends LxObject,
	Key extends LxValue,
	Result extends LxObject,
>(resultSelector: (key: Key, items: SubQuerySource<Input>) => Result): DbObject<Result> {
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
		throw new Error('Expected exactly two parameters: key and items')
	}

	const keyParam = params[0]
	const itemsParam = params[1]

	if (keyParam.type !== 'Identifier' || itemsParam.type !== 'Identifier') {
		throw new Error('Parameters must be identifiers')
	}

	// Extract the actual expression from the function body
	const expr = functionNode.body
	const properties: Record<string, DbValue> = {}

	// `key` → group key, `items` → aggregate sentinel (see nodes.ts capture).
	const groupVarMap: Record<string, DbValue> = {
		[keyParam.name]: new DbVariable('__key', {}),
		[itemsParam.name]: new DbVariable('__items', {}),
	}


	for (const prop of expr.properties) {
		if (prop.type === 'Property') {
			const key =
				prop.key.type === 'Identifier' ? prop.key.name : String((prop.key as Literal).value)

			// Parse the value expression, replacing references to key and items parameters
			const valueExpr = prop.value as Expression
			const parsedValue = toDbValue(parseExpression(valueExpr, groupVarMap), {})

			properties[key] = parsedValue
		}
		// Skip spread elements and method definitions as they're not supported in our object literals
	}

	return new DbObject<Result>(properties as AnalyzedObject<Result>)
}
