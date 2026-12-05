import { expect } from 'chai'
import { EXPRESSION_DEF, GRAMMAR_DEF } from '../src/grammar-def'
import { expressionRules, getTextMateGrammar } from '../src/grammars'

const BT = '/*`*/'.slice(2, 3)

/** Every name the `expression-language` spec says we translate. */
const SPEC_CALLS = [
	// aggregates + group where
	'count',
	'sum',
	'avg',
	'min',
	'max',
	'where',
	// string ops
	'toUpperCase',
	'toLowerCase',
	'startsWith',
	'endsWith',
	'contains',
	'concat',
	'replace',
	'substring',
	'indexOf',
	'length',
	'trim',
	// math surface
	'floor',
	'ceil',
	'round',
	'abs',
	// null/empty checks + group DefaultIfEmpty
	'isEmpty',
	'isNullOrEmpty',
	'isNull',
	'isNotNull',
	'like',
	'DefaultIfEmpty',
]

const SPEC_OPERATORS = [
	'!=',
	'<',
	'>',
	'<=',
	'>=',
	'+',
	'-',
	'*',
	'/',
	'%',
	'&&',
	'||',
	'!',
	'??',
	'?:',
]

describe('lq-expression-grammar', () => {
	it('vocabulary keys exist on GRAMMAR_DEF.expressions', () => {
		const e = GRAMMAR_DEF.expressions
		for (const k of [
			'constants',
			'number',
			'strings',
			'operators',
			'calls',
			'punctuation',
		] as const) {
			expect(e[k], k).to.not.be.undefined
		}
		expect(e.operators.length).to.be.greaterThan(0)
		expect(e.calls.length).to.be.greaterThan(0)
	})

	it('every expression-language call name is in the vocabulary', () => {
		for (const name of SPEC_CALLS) {
			expect(EXPRESSION_DEF.calls, name).to.include(name)
		}
	})

	it('every expression-language operator is in the vocabulary', () => {
		for (const op of ['!=', '<', '>', '<=', '>=', '+', '-', '*', '/', '%', '&&', '||', '!', '??']) {
			expect(EXPRESSION_DEF.operators, op).to.include(op)
		}
		// ternary `?:` travels as its two halves; both must tokenize
		expect(EXPRESSION_DEF.operators).to.include('?')
		expect(EXPRESSION_DEF.operators).to.include(':')
		void SPEC_OPERATORS
	})

	it('booleans/null/NaN/Infinity are constants', () => {
		for (const c of ['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']) {
			expect(EXPRESSION_DEF.constants, c).to.include(c)
		}
	})

	it('finance filter tokenizes to variable/property/operator/string', () => {
		const repo = getTextMateGrammar().repository as Record<string, { match: string }>
		const at = (rule: string, body: string): RegExpMatchArray | null => {
			const m = body.match(new RegExp(repo[rule].match))
			return m
		}
		const body = "where g.key != 'Finance'"
		expect(at('clause', body)?.[0]).to.equal('where')
		// `.key` is member access, not a clause
		expect(at('clause', 'g.key')?.[0]).to.equal(undefined)
		expect(at('member', body)?.[0]).to.equal('.key')
		expect(at('operator', body)?.[0]).to.equal('!=')
		expect(at('string', body)?.[0]).to.equal("'Finance'")
	})

	it('group projection tokenizes braces/property/call', () => {
		const repo = getTextMateGrammar().repository as Record<string, { match: string }>
		const body = '{ dept: g.key, n: g.count() }'
		expect(body.match(new RegExp(repo.punctuation.match))?.[0]).to.equal('{')
		expect(body.match(new RegExp(repo.member.match))?.[0]).to.equal('.key')
		// `g.count()` -- `.count` followed by `(` is a call, not a member
		expect('.count()'.match(new RegExp(repo.call.match))?.[0]).to.include('.count')
	})

	it('u.where never matches the clause rule (member-position guard)', () => {
		const repo = getTextMateGrammar().repository as Record<string, { match: string }>
		const clauseRe = new RegExp(repo.clause.match, 'g')
		const body = 'where u.where > 0'
		const hits = [...body.matchAll(clauseRe)].map((m) => m[0])
		// exactly the leading clause `where`; the member is excluded
		expect(hits).to.deep.equal(['where'])
	})

	it('placeholder rule fires before operators', () => {
		const repo = getTextMateGrammar().repository as Record<string, { match: string }>
		const body = 'where g.key != ${threshold} && g.key != ' + "'Finance'"
		expect(body.match(new RegExp(repo.placeholder.match))?.[0]).to.equal('${threshold}')
		// no operator-looking text lives inside `${threshold}`
		const ph = '${threshold}'.match(new RegExp(repo.operator.match))
		expect(ph).to.equal(null)
		// rules stay in the documented order: string/placeholder before operator
		const order = expressionRules().map((r) => r.name)
		expect(order.indexOf('string')).to.be.lessThan(order.indexOf('operator'))
		expect(order.indexOf('placeholder')).to.be.lessThan(order.indexOf('operator'))
		expect(order.indexOf('call')).to.be.lessThan(order.indexOf('clause'))
		void BT
	})
})
