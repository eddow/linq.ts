import { readFileSync } from 'node:fs'
import { from } from '@linq.ts/core'
import { expect } from 'chai'
import { GRAMMAR_DEF } from '../src/grammar-def'
import { getMonarchDef, getTextMateGrammar, getTreeSitterRules } from '../src/grammars'
import { parseLqBody } from '../src/parser'
import { compileSource, findLqTemplates, lqPlugin, validateSource } from '../src/plugin'

// File samples embed raw lq`...` templates. A block comment holds the
// backtick char so no test source ever nests template literals (BT === '`').
const BT = '/*`*/'.slice(2, 3)
const NL = '\n'
const SQ = "'"

function lqFile(body: string): string {
	return `const q = lq${BT}${body}${BT}`
}

describe('lq-build-plugin', () => {
	it('validate-only fails the build naming clause 2 + unknown var', () => {
		const errors = validateSource(lqFile('from u in ${users} where x > 0 select u'), 'file.ts')
		expect(errors.join(NL)).to.match(/clause 2/)
		expect(errors.join(NL)).to.match(/x/)
	})
	it('validate-only passes clean templates', () => {
		expect(validateSource(lqFile('from u in ${users} select u'), 'f.ts')).to.deep.equal([])
	})
	it('validate-only passes a realistic file with mixed templates', () => {
		const src = [
			`import lq from ${SQ}@linq.ts/lq${SQ}`,
			`const a = lq${BT}from u in \${users} where u.age > 20 orderby u.dept, u.age descending select u.name${BT}`,
			'const b = lq' +
				BT +
				'from u in ${users} join d in ${depts} on u.deptId equals d.id into g select { name: u.name, n: g.count() }' +
				BT,
		].join(NL)
		expect(validateSource(src, 'app.ts')).to.deep.equal([])
		const plugin = lqPlugin({ mode: 'validate-only' })
		expect((plugin.transform as (c: string, id: string) => unknown)(src, 'app.ts')).to.equal(null)
	})
	it('transform throws on typo (fails the build)', () => {
		const plugin = lqPlugin({ mode: 'validate-only' })
		expect(() =>
			(plugin.transform as (c: string, id: string) => unknown)(
				lqFile('from u in ${users} where x > 0 select u'),
				'f.ts'
			)
		).to.throw(/clause 2/)
	})
	it('compile mode emits the equivalent method chain with a sourcemap', () => {
		const plugin = lqPlugin({ mode: 'compile' })
		const out = (plugin.transform as (c: string, id: string) => unknown)(
			lqFile('from u in ${users} where u.age > 25 select u.name'),
			'f.ts'
		) as { code: string; map: { version: number } }
		expect(out.code).to.include('.where((u) => (u.age > 25))')
		expect(out.code).to.include('.select((u) => (u.name))')
		expect(out.map.version).to.equal(3)
	})
	it('compile mode parity: emitted calls return runtime-identical rows', async () => {
		const users = [
			{ name: 'a', age: 20 },
			{ name: 'b', age: 30 },
		]
		const [compiled] = compileSource(
			lqFile('from u in ${users} where u.age > 25 select u.name'),
			'f.ts'
		)
		const runtimeRows = await from(users)
			.where((u) => u.age > 25)
			.select((u) => u.name)
			.toArray()
		// eslint-disable-next-line @typescript-eslint/no-implied-eval
		const fn = new Function('from', 'users', `return ${compiled.code}.toArray()`) as (
			f: typeof from,
			u: typeof users
		) => Promise<unknown[]>
		expect(await fn(from, users)).to.deep.equal(runtimeRows)
		expect(await fn(from, users)).to.deep.equal(['b'])
	})
	it('compile mode falls back to the runtime tag when not statically analyzable', () => {
		// Double orderby replaces (runtime semantics) but has no single-chain emission:
		// validation passes, yet compile leaves it for the runtime tag.
		const plugin = lqPlugin({ mode: 'compile' })
		const src = lqFile('from u in ${users} orderby u.age orderby u.name select u.name')
		expect(validateSource(src, 'f.ts')).to.deep.equal([])
		expect((plugin.transform as (c: string, id: string) => unknown)(src, 'f.ts')).to.equal(null)
	})
	it('finds template spans', () => {
		expect(findLqTemplates(`a lq${BT}from u in x select u${BT} b`)).to.have.length(1)
	})
	it('finds generic calls like lq<Row>`...`', () => {
		const src = `const q = lq<Row>${BT}from u in \${users} select u${BT}`
		const found = findLqTemplates(src)
		expect(found).to.have.length(1)
		expect(src.slice(found[0].start, found[0].end)).to.equal(src.slice('const q = '.length))
		expect(validateSource(src, 'f.ts')).to.deep.equal([])
	})
	it('build plugin honours the tag option', () => {
		const src = `const q = linq${BT}from u in \${users} where x > 0 select u${BT}`
		const plugin = lqPlugin({ tag: 'linq' })
		expect(() => (plugin.transform as (c: string, id: string) => unknown)(src, 'f.ts')).to.throw(
			/clause 2/
		)
		const defaultPlugin = lqPlugin()
		expect((defaultPlugin.transform as (c: string, id: string) => unknown)(src, 'f.ts')).to.equal(
			null
		)
	})
	it('honours a custom tag name', () => {
		const custom = `const q = linq${BT}from u in \${users} select u${BT}`
		expect(findLqTemplates(custom, 'linq')).to.have.length(1)
		expect(findLqTemplates(custom)).to.have.length(0)
		expect(validateSource(custom, 'f.ts', 'linq')).to.deep.equal([])
		const bad = `const q = linq${BT}from u in \${users} where x > 0 select u${BT}`
		expect(validateSource(bad, 'f.ts', 'linq').join(NL)).to.match(/clause 2/)
		expect(validateSource(bad, 'f.ts')).to.deep.equal([])
	})
})

describe('lq-grammars', () => {
	it('single-source: every clause keyword appears in all builders', () => {
		const tm = JSON.stringify(getTextMateGrammar())
		const mo = JSON.stringify(getMonarchDef())
		const ts = getTreeSitterRules()
		for (const kw of GRAMMAR_DEF.clauses) {
			expect(tm).to.include(kw)
			expect(mo).to.include(kw)
			expect(ts).to.include(kw)
		}
	})
	it('member named like a keyword lexes as member, clause still splits', () => {
		const NUL = String.fromCharCode(0)
		const q = parseLqBody(`from u in ${NUL}0${NUL} where u.where > 0 select u`, 1)
		expect(q.clauses.map((c) => c.kind)).to.deep.equal(['from', 'where', 'select'])
		const tm = JSON.stringify(getTextMateGrammar())
		expect(tm).to.include('where')
	})
	it('runtime entry never imports node-only plugin (import boundary)', () => {
		const src = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
		expect(src).to.not.match(/from\s+['"]\.\/plugin['"]/)
		expect(src).to.not.match(/require\(['"]\.\/plugin['"]\)/)
		expect(src).to.not.match(/\bunplugin\b/i)
	})
})
