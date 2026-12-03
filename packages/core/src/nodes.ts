import type { Expression, Identifier, PrivateIdentifier } from 'acorn'
import { DbAtom, DbObject, DbOperator, type DbValue, DbVariable } from './lx-types'

type BinaryOperator = string
type UnaryOperator = '!' | '-' | '+'
type TernaryOperator = '?:'

type UnaryNode = { type: 'unary'; operator: UnaryOperator; argument: PredicateNode }
type TernaryNode = {
	type: 'ternary'
	operator: TernaryOperator
	condition: PredicateNode
	consequent: PredicateNode
	alternate: PredicateNode
}
type CallNode = { type: 'call'; name: string; args: PredicateNode[] }
type ObjectNode = { type: 'object'; properties: { key: string; value: PredicateNode }[] }
type PredicateNode =
	| { type: 'binary'; operator: BinaryOperator; left: PredicateNode; right: PredicateNode }
	| UnaryNode
	| TernaryNode
	| CallNode
	| ObjectNode
	| { type: 'member'; property: string }
	| { type: 'literal'; value: any }
	| { type: 'identifier'; name: string }

export function toDbValue(node: PredicateNode, variableMap: Record<string, DbValue>): DbValue {
	switch (node.type) {
		case 'binary': {
			const left = toDbValue(node.left, variableMap)
			const right = toDbValue(node.right, variableMap)
			return new DbOperator(node.operator, left, right)
		}
		case 'unary': {
			const argument = toDbValue(node.argument, variableMap)
			return new DbOperator(node.operator, argument)
		}
		case 'ternary': {
			const condition = toDbValue(node.condition, variableMap)
			const consequent = toDbValue(node.consequent, variableMap)
			const alternate = toDbValue(node.alternate, variableMap)
			return new DbOperator(node.operator, condition, consequent, alternate)
		}
		case 'call': {
			const args = node.args.map((arg) => toDbValue(arg, variableMap))
			return new DbOperator(node.name, ...args)
		}
		case 'object': {
			const properties: Record<string, DbValue> = {}
			for (const { key, value } of node.properties) {
				properties[key] = toDbValue(value, variableMap)
			}
			return new DbObject(properties)
		}
		case 'member': {
			return new DbVariable(node.property, variableMap)
		}
		case 'literal': {
			return new DbAtom(node.value)
		}
		case 'identifier': {
			return new DbVariable(node.name, variableMap)
		}
	}
	throw new Error(`Unsupported node type: ${(node as any).type}`)
}

const jsOperators: Record<string, undefined | string> = {
	'==': '=',
	'!=': '!=',
	'===': '=',
	'!==': '!=',
}

export function parseExpression(
	expr: Expression | PrivateIdentifier,
	variableMap: Record<string, DbValue> = {}
): PredicateNode {
	if (expr.type === 'Identifier') {
		const name = expr.name
		if (name in variableMap) {
			return { type: 'member', property: (variableMap[name] as DbVariable).name }
		}
		return { type: 'identifier', name }
	}

	if (expr.type === 'Literal') {
		return { type: 'literal', value: expr.value }
	}

	if (expr.type === 'MemberExpression') {
		const property = (expr.property as Identifier | PrivateIdentifier).name
		return { type: 'member', property }
	}

	if (expr.type === 'BinaryExpression') {
		const operator = (jsOperators[expr.operator] ?? expr.operator) as BinaryOperator
		return {
			type: 'binary',
			operator,
			left: parseExpression(expr.left, variableMap),
			right: parseExpression(expr.right, variableMap),
		}
	}

	if (expr.type === 'UnaryExpression') {
		const operator = expr.operator as UnaryOperator
		return {
			type: 'unary',
			operator,
			argument: parseExpression(expr.argument, variableMap),
		}
	}

	if (expr.type === 'ConditionalExpression') {
		return {
			type: 'ternary',
			operator: '?:',
			condition: parseExpression(expr.test, variableMap),
			consequent: parseExpression(expr.consequent, variableMap),
			alternate: parseExpression(expr.alternate, variableMap),
		}
	}

	if (expr.type === 'CallExpression') {
		const callee = expr.callee
		if (callee.type === 'MemberExpression') {
			const property = (callee.property as Identifier | PrivateIdentifier).name
			const applied = parseExpression(callee.object as Expression, variableMap)
			return {
				type: 'call',
				name: property,
				args: [
					applied,
					...expr.arguments.map((arg) => parseExpression(arg as Expression, variableMap)),
				],
			}
		}
		throw new Error('Unsupported call expression')
	}

	throw new Error(`Unsupported expression type: ${expr.type}`)
}
