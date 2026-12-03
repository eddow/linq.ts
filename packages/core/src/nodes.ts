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
type TemplateNode = { type: 'template'; parts: (PredicateNode | { type: 'raw'; value: string })[] }
type MemberNode = { type: 'member'; object: string | null; property: string }
type PredicateNode =
	| { type: 'binary'; operator: BinaryOperator; left: PredicateNode; right: PredicateNode }
	| UnaryNode
	| TernaryNode
	| CallNode
	| ObjectNode
	| TemplateNode
	| MemberNode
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
		case 'template': {
			const args = node.parts.map((part) =>
				part.type === 'raw' ? new DbAtom(part.value) : toDbValue(part, variableMap)
			)
			return new DbOperator('concat', ...args)
		}
		case 'object': {
			const properties: Record<string, DbValue> = {}
			for (const { key, value } of node.properties) {
				properties[key] = toDbValue(value, variableMap)
			}
			return new DbObject(properties)
		}
		case 'member': {
			// `key` / `items` map to sentinels in parseGroupResult; preserve
			// `key.<col>` as `__key.<col>` so groupBy can tell a key
			// reference from a plain column of the same name.
			if ((node as MemberNode).object === '__key') {
				return new DbVariable(`__key.${node.property}`, variableMap)
			}
			return new DbVariable(node.property, variableMap)
		}
		case 'literal': {
			return new DbAtom(node.value)
		}
		case 'identifier': {
			// Free identifiers are NOT columns. The lambda parameter's
			// properties arrive as `member` nodes; a bare identifier here is
			// a closure local (e.g. `evil` in `u.name === evil`), which the
			// remote provider cannot capture. Fail explicitly instead of
			// silently compiling it as a `??` column reference.
			throw new Error(
				`Unsupported free identifier '${node.name}': only lambda-parameter properties can be compiled. ` +
					`Inline the value as a literal or pass it through a supported operator.`
			)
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
			const mapped = (variableMap[name] as DbVariable).name
			// Sentinels (`__key`, `__items`) travel in `object` so member
			// handling can tell `key.<col>` from a plain column; the old
			// shape (property only) collapsed that distinction.
			return { type: 'member', object: mapped, property: mapped }
		}
		return { type: 'identifier', name }
	}

	if (expr.type === 'Literal') {
		return { type: 'literal', value: expr.value }
	}

	if (expr.type === 'MemberExpression') {
		const property = (expr.property as Identifier | PrivateIdentifier).name
		// Carry the object name so `key.<col>` (group key ref) stays
		// distinguishable from a plain `<col>` column reference. The object
		// is the lambda param for normal queries (`u.age` → object `u`),
		// or the sentinel `__key` inside parseGroupResult.
		const object =
			expr.object.type === 'Identifier'
				? (variableMap[expr.object.name] as DbVariable | undefined)?.name ?? expr.object.name
				: null
		return { type: 'member', object, property }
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

	if (expr.type === 'LogicalExpression') {
		// `&&`, `||`, `??` parse as LogicalExpression (not BinaryExpression) in acorn
		return {
			type: 'binary',
			operator: expr.operator as BinaryOperator,
			left: parseExpression(expr.left as Expression, variableMap),
			right: parseExpression(expr.right as Expression, variableMap),
		}
	}

	if (expr.type === 'TemplateLiteral') {
		// `${u.name} ${u.email}` → template parts; empty raws are dropped so
		// leading/trailing interpolations don't add junk empty-string args
		const parts: TemplateNode['parts'] = []
		const quasis = (expr as any).quasi ?? (expr as any).quasis
		const expressions = (expr as any).expression ?? (expr as any).expressions
		for (let i = 0; i < quasis.length; i++) {
			const cooked = quasis[i].value?.cooked ?? quasis[i].value?.raw ?? ''
			if (cooked !== '') {
				parts.push({ type: 'raw', value: cooked })
			}
			if (i < expressions.length) {
				parts.push(parseExpression(expressions[i] as Expression, variableMap))
			}
		}
		return { type: 'template', parts }
	}

	if (expr.type === 'UnaryExpression') {
		const operator = expr.operator as UnaryOperator
		// Unary minus on a numeric literal folds to a negative literal, so
		// `-1` parses as DbAtom(-1) rather than DbOperator('-', DbAtom(1)).
		// Any other unary form (incl. `-x`) stays a DbOperator node.
		if (operator === '-' && expr.argument.type === 'Literal' && typeof expr.argument.value === 'number') {
			return { type: 'literal', value: -expr.argument.value }
		}
		if (operator === '+' && expr.argument.type === 'Literal' && typeof expr.argument.value === 'number') {
			return { type: 'literal', value: expr.argument.value }
		}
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
			// `items.count()` / `items.sum(i => i.age)` — the items-parameter
			// aggregates captured for groupBy. `items` was mapped to the
			// `__items` sentinel, which surfaces here as a member node.
			// Anything else (e.g. `u.name.startsWith(..)`) is a normal call.
			const isItemsRef =
				(applied.type === 'identifier' && applied.name === '__items') ||
				(applied.type === 'member' && (applied as MemberNode).property === '__items')
			if (property === 'count' && isItemsRef) {
				if (expr.arguments.length !== 0) {
					throw new Error(`Unsupported call: 'count' on a group takes no selector`)
				}
				return { type: 'call', name: '__count', args: [] }
			}
			if (
				(property === 'sum' || property === 'avg' || property === 'min' || property === 'max') &&
				isItemsRef
			) {
				if (expr.arguments.length !== 1 || expr.arguments[0].type !== 'ArrowFunctionExpression') {
					throw new Error(
						`Unsupported call: '${property}' on a group takes a single (item) => ... selector`
					)
				}
				const lambda = expr.arguments[0] as any
				if (lambda.params.length !== 1 || lambda.params[0].type !== 'Identifier') {
					throw new Error(`Unsupported call: '${property}' selector must take one parameter`)
				}
				const body = lambda.body.type === 'BlockStatement'
					? (() => {
							const ret = lambda.body.body.find((s: any) => s.type === 'ReturnStatement')
							if (!ret?.argument) {
								throw new Error(`Unsupported call: '${property}' selector must return an expression`)
							}
							return ret.argument as Expression
						})()
					: (lambda.body as Expression)
				// `item.age` is a MemberExpression → plain column member node;
				// the lambda param needs no mapping since the object is ignored.
				const sel = parseExpression(body, variableMap)
				return { type: 'call', name: `__${property}`, args: [sel] }
			}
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
