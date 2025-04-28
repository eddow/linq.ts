import type {
	UnaryExpression as AcornUnaryExpression,
	BinaryExpression,
	CallExpression,
	ConditionalExpression,
	Expression,
	Identifier,
	Literal,
	MemberExpression,
	PrivateIdentifier,
	SequenceExpression,
} from 'acorn'
import {
	DbObject,
	type DbOperation,
	DbOperator,
	type DbValue,
	GivenDbValue,
	VariableDbValue,
} from './lx-types.js'

type BinaryOperator = keyof DbOperation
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

export function toDbValue(node: PredicateNode): DbValue<any> | DbObject<any> {
	switch (node.type) {
		case 'binary': {
			const left = toDbValue(node.left)
			const right = toDbValue(node.right)
			return new DbOperator(node.operator, left, right)
		}
		case 'unary': {
			const argument = toDbValue(node.argument)
			return new DbOperator(node.operator, argument)
		}
		case 'ternary': {
			const condition = toDbValue(node.condition)
			const consequent = toDbValue(node.consequent)
			const alternate = toDbValue(node.alternate)
			return new DbOperator(node.operator, condition, consequent, alternate)
		}
		case 'call': {
			const args = node.args.map((arg) => toDbValue(arg))
			return new DbOperator(node.name as keyof DbOperation, ...args)
		}
		case 'object': {
			const properties: Record<string, DbValue<any>> = {}
			for (const { key, value } of node.properties) {
				properties[key] = toDbValue(value)
			}
			return new DbObject(properties)
		}
		case 'member': {
			return new VariableDbValue(node.property)
		}
		case 'literal': {
			return new GivenDbValue(node.value)
		}
		case 'identifier': {
			return new VariableDbValue(node.name)
		}
	}
	throw new Error(`Unsupported node type: ${(node as any).type}`)
}

export function parseExpression(expr: Expression | PrivateIdentifier): PredicateNode {
	if (expr.type === 'SequenceExpression') {
		const seqExpr = expr as SequenceExpression
		// Take the last expression in the sequence
		return parseExpression(seqExpr.expressions[seqExpr.expressions.length - 1])
	}

	if (expr.type === 'BinaryExpression') {
		const binExpr = expr as BinaryExpression
		const operatorMap: Record<string, BinaryOperator> = {
			'===': '==',
			'==': '==',
			'!==': '!=',
			'!=': '!=',
			'<': '<',
			'>': '>',
			'<=': '<=',
			'>=': '>=',
			'&&': '&&',
			'||': '||',
			'+': '+',
			'-': '-',
			'*': '*',
			'/': '/',
			'%': '%',
		}

		const operator = operatorMap[binExpr.operator]
		if (!operator) {
			throw new Error(`Unsupported binary operator: ${binExpr.operator}`)
		}

		// Handle chained operations like a + b + c
		if (
			binExpr.left.type === 'BinaryExpression' &&
			(binExpr.left as BinaryExpression).operator === binExpr.operator
		) {
			const leftBin = binExpr.left as BinaryExpression
			return {
				type: 'call',
				name: operator,
				args: [
					parseExpression(leftBin.left),
					parseExpression(leftBin.right),
					parseExpression(binExpr.right),
				],
			}
		}

		return {
			type: 'binary',
			operator,
			left: parseExpression(binExpr.left),
			right: parseExpression(binExpr.right),
		}
	}

	if (expr.type === 'UnaryExpression') {
		const unaryExpr = expr as AcornUnaryExpression
		const operatorMap: Record<string, UnaryOperator> = {
			'!': '!',
			'-': '-',
			'+': '+',
		}

		const operator = operatorMap[unaryExpr.operator]
		if (!operator) {
			throw new Error(`Unsupported unary operator: ${unaryExpr.operator}`)
		}

		return {
			type: 'unary',
			operator,
			argument: parseExpression(unaryExpr.argument),
		}
	}

	if (expr.type === 'ConditionalExpression') {
		const condExpr = expr as ConditionalExpression
		return {
			type: 'ternary',
			operator: '?:',
			condition: parseExpression(condExpr.test),
			consequent: parseExpression(condExpr.consequent),
			alternate: parseExpression(condExpr.alternate),
		}
	}

	if (expr.type === 'CallExpression') {
		const callExpr = expr as CallExpression
		const callee = callExpr.callee

		if (callee.type === 'MemberExpression') {
			const memberExpr = callee as MemberExpression
			const property = (memberExpr.property as Identifier | PrivateIdentifier).name
			const object = parseExpression(memberExpr.object as Expression)
			return {
				type: 'call',
				name: property,
				args: [object, ...callExpr.arguments.map((arg) => parseExpression(arg as Expression))],
			}
		}

		if (callee.type !== 'Identifier') {
			throw new Error('Function calls must use an identifier or member expression')
		}

		return {
			type: 'call',
			name: callee.name,
			args: callExpr.arguments.map((arg) => parseExpression(arg as Expression)),
		}
	}

	if (expr.type === 'MemberExpression') {
		const memberExpr = expr as MemberExpression
		const property = (memberExpr.property as Identifier | PrivateIdentifier).name
		return { type: 'member', property }
	}

	if (expr.type === 'Literal') {
		const literalExpr = expr as Literal
		return { type: 'literal', value: literalExpr.value }
	}

	if (expr.type === 'Identifier') {
		const identExpr = expr as Identifier
		return { type: 'identifier', name: identExpr.name }
	}

	throw new Error(`Unsupported expression type: ${expr.type}`)
}
