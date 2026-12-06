import { expect } from 'chai'
import {
	computeSemanticTokens,
	getConfiguredTag,
	type LqLegend,
	makeLegend,
} from '../src/extension'
import {
	create,
	diagnosticsFor,
	findLqTemplates,
	LqServerPlugin,
	offsetToPosition,
	resolveTag,
} from '../src/index'

describe('lq-editors language service', () => {
	it('locates lq templates', () => {
		expect(findLqTemplates(`const q = lq\`from u in \${users} select u\``)).to.have.length(1)
	})
	it('diagnoses typos with runtime-identical clause strings', () => {
		const errors = diagnosticsFor(
			`const q = lq\`from u in \${users} where x > 0 select u\``,
			'f.ts'
		)
		expect(errors.join('\n')).to.match(/clause 2/)
	})
	it('passes clean templates', () => {
		expect(diagnosticsFor(`const q = lq\`from u in \${users} select u\``, 'f.ts')).to.deep.equal([])
	})
	it('supports a custom tag for templates and diagnostics', () => {
		const custom = `const q = linq\`from u in \${users} select u\``
		expect(findLqTemplates(custom, 'linq')).to.have.length(1)
		expect(findLqTemplates(custom)).to.have.length(0)
		expect(diagnosticsFor(custom, 'f.ts', 'linq')).to.deep.equal([])
		const badLinq = `const q = linq\`from u in \${users} where x > 0 select u\``
		expect(diagnosticsFor(badLinq, 'f.ts', 'linq').join('\n')).to.match(/clause 2/)
		expect(diagnosticsFor(badLinq, 'f.ts')).to.deep.equal([])
	})
	it('plugin object exposes the server surface', () => {
		expect(LqServerPlugin.name).to.equal('lq-editors')
	})
	it('plugin factory honours configured tags', () => {
		expect(resolveTag(undefined, undefined)).to.equal('lq')
		expect(resolveTag('linq', 'lq')).to.equal('linq')
		expect(resolveTag(undefined, 'linq')).to.equal('linq')
		expect(offsetToPosition('a\nbc', 3)).to.deep.equal({ line: 1, offset: 1 })
		const good = `const q = linq\`from u in \${users} select u\``
		const bad = `const q = linq\`from u in \${users} where x > 0 select u\``
		const badLq = `const q = lq\`from u in \${users} where x > 0 select u\``
		const base = {
			getSemanticDiagnostics: () => [] as unknown[],
		}
		const host = { readFile: (f: string) => (f === 'f.ts' ? bad : undefined) }
		const handlers: ((c: unknown) => void)[] = []
		const project = {
			getCompilerOptions: () => ({ plugins: [{ name: 'lq-editors' }] }),
			onConfigurationChanged: (h: (c: unknown) => void) => {
				handlers.push(h)
			},
		}
		const svc = create({
			languageService: base,
			languageServiceHost: host,
			project,
			config: { tagName: 'linq' },
		})
		expect(svc.getSemanticDiagnostics?.('f.ts')).to.have.length(1)
		// tsconfig entry overrides a stale configured tag.
		const svcTs = create({
			languageService: base,
			languageServiceHost: host,
			project: {
				getCompilerOptions: () => ({ plugins: [{ name: 'lq-editors', tagName: 'linq' }] }),
			},
			config: { tagName: 'lq' },
		})
		expect(svcTs.getSemanticDiagnostics?.('f.ts')).to.have.length(1)
		const host2 = { readFile: (f: string) => (f === 'f.ts' ? badLq : undefined) }
		const svc2 = create({
			languageService: base,
			languageServiceHost: host2,
			project: { getCompilerOptions: () => ({ plugins: [] }) },
			config: { tagName: 'lq' },
		})
		expect(svc2.getSemanticDiagnostics?.('f.ts')).to.have.length(1)
		const svc3 = create({
			languageService: base,
			languageServiceHost: { readFile: () => good },
			project: { getCompilerOptions: () => ({ plugins: [] }) },
			config: { tagName: 'linq' },
		})
		expect(svc3.getSemanticDiagnostics?.('f.ts')).to.deep.equal([])
	})
	it('grammar parity: member named like a keyword colours only the clause', () => {
		const legend = makeLegend()
		const src = `const q = lq\`from u in \${users} where u.where > 0 select u\``
		const tokens = computeSemanticTokens(src, 'lq', legend).data
		// clause keywords (from/where/select): exactly 3 keyword tokens; the
		// `where` after `u.` is a property, never a keyword.
		const kwIdx = legend.tokenTypes.indexOf('keyword')
		const kws: string[] = []
		for (let i = 0; i < tokens.length; i += 5) {
			if (tokens[i + 3] === kwIdx)
				kws.push(src.split('\n')[tokens[i]].slice(tokens[i + 1], tokens[i + 1] + tokens[i + 2]))
		}
		expect(kws).to.deep.equal(['from', 'in', 'where', 'select'])
		const custom = `const q = linq\`from u in \${users} select u\``
		expect(computeSemanticTokens(custom, 'linq', legend).data.length / 5).to.be.greaterThan(0)
		expect(computeSemanticTokens(custom, 'lq', legend).data).to.deep.equal([])
		expect(getConfiguredTag()).to.equal('lq')
		expect(getConfiguredTag(() => 'linq')).to.equal('linq')
	})
	it('expression tokens: finance filter and group projection', () => {
		const legend = makeLegend()
		const at = (src: string): Map<string, string[]> => {
			const data = computeSemanticTokens(src, 'lq', legend).data
			const lines = src.split('\n')
			const out = new Map<string, string[]>()
			for (let i = 0; i < tokens(data).length; i++) {
				const [line, col, len, ti] = tokens(data)[i]
				const text = lines[line].slice(col, col + len)
				const type = legend.tokenTypes[ti]
				if (!out.has(type)) out.set(type, [])
				out.get(type)?.push(text)
			}
			return out
			function tokens(d: number[]): number[][] {
				const rows: number[][] = []
				for (let j = 0; j < d.length; j += 5) rows.push(d.slice(j, j + 5))
				return rows
			}
		}
		const BT = String.fromCharCode(96)
		const fin = at(`const q = lq${BT}from g in \${rows} where g.key != 'Finance' select g${BT}`)
		expect(fin.get('string')).to.deep.equal(["'Finance'"])
		expect(fin.get('operator')).to.include('!=')
		expect(fin.get('property')).to.include('key')
		expect(fin.get('keyword')).to.include('where')
		const proj = at(
			`const q = lq${BT}from g in \${rows} group u by u.dept into g select { dept: g.key, n: g.count() }${BT}`
		)
		expect(proj.get('method')).to.include('count')
		expect(proj.get('property')).to.include('key')
		// punctuation has no legend slot by design (TextMate owns `{}`);
		// the static grammar repository still carries the punctuation rule.
		expect(legend.tokenTypes).to.not.include('punctuation')
	})
	it('receiver projection tokens classify against the original template', () => {
		const legend = makeLegend()
		const BT = String.fromCharCode(96)
		const src = `const q = lq${BT}from u in \${users} select u.{ id, name: u.name.toLowerCase() }${BT}`
		const data = computeSemanticTokens(src, 'lq', legend).data
		const texts = (type: (typeof legend.tokenTypes)[number]): string[] => {
			const idx = legend.tokenTypes.indexOf(type)
			const lines = src.split('\n')
			const out: string[] = []
			for (let j = 0; j < data.length; j += 5) {
				if (data[j + 3] === idx)
					out.push(lines[data[j]].slice(data[j + 1], data[j + 1] + data[j + 2]))
			}
			return out
		}
		// Receiver + range uses stay variables; copied keys are bare (same as
		// ordinary object keys); explicit values classify as usual.
		expect(texts('variable').filter((t) => t === 'u')).to.have.length(3)
		expect(texts('property')).to.deep.equal(['name'])
		expect(texts('method')).to.deep.equal(['toLowerCase'])
	})
	it('receiver shorthand diagnostics point at the original select', () => {
		const BT = String.fromCharCode(96)
		const dup = `const q = lq${BT}from u in \${users} select u.{ name, name: u.name }${BT}`
		expect(diagnosticsFor(dup, 'f.ts').join('\n')).to.match(/duplicate output field 'name'/)
		expect(diagnosticsFor(dup, 'f.ts').join('\n')).to.match(/clause 2 \(select\)/)
		const unknown = `const q = lq${BT}from u in \${users} select x.{ id }${BT}`
		expect(diagnosticsFor(unknown, 'f.ts').join('\n')).to.match(/unknown range variable 'x'/)
		const clean = `const q = lq${BT}from u in \${users} select u.{ id, name: u.name }${BT}`
		expect(diagnosticsFor(clean, 'f.ts')).to.deep.equal([])
	})
	it('placeholder spans stay opaque and ordered', () => {
		const legend: LqLegend = makeLegend()
		const BT = String.fromCharCode(96)
		const src = `const q = lq${BT}from u in \${users} where g.key != \${threshold} && u.where > 0 select u${BT}`
		const data = computeSemanticTokens(src, 'lq', legend).data
		const lines = src.split('\n')
		const texts = (type: LqLegend['tokenTypes'][number]): string[] => {
			const idx = legend.tokenTypes.indexOf(type)
			const out: string[] = []
			for (let j = 0; j < data.length; j += 5) {
				if (data[j + 3] === idx)
					out.push(lines[data[j]].slice(data[j + 1], data[j + 1] + data[j + 2]))
			}
			return out
		}
		// placeholders are single opaque variable spans...
		expect(texts('variable').filter((t) => t.startsWith('${'))).to.have.length(2)
		// ...operators still fire outside them, and strings stay strings
		expect(texts('operator')).to.include('!=')
		expect(texts('operator')).to.include('&&')
		// member-position guard holds with placeholders in the mix: one `where`
		expect(texts('keyword').filter((t) => t === 'where')).to.have.length(1)
	})
	it('write syntax errors match runtime clause-index diagnostics (custom tags too)', () => {
		const BT = String.fromCharCode(96)
		const bad = `const q = lq${BT}update u in \${t} orderby u.id select { age: 1 }${BT}`
		expect(diagnosticsFor(bad, 'f.ts').join('\n')).to.match(/clause 2 \(orderby\)/)
		expect(diagnosticsFor(bad, 'f.ts').join('\n')).to.match(/not supported in a write template/)
		const custom = `const q = linq${BT}update u in \${t} orderby u.id select { age: 1 }${BT}`
		expect(diagnosticsFor(custom, 'f.ts', 'linq').join('\n')).to.match(/clause 2 \(orderby\)/)
		expect(diagnosticsFor(custom, 'f.ts')).to.deep.equal([])
		expect(diagnosticsFor(`const q = lq${BT}delete u in \${t}${BT}`, 'f.ts')).to.deep.equal([])
	})
	it('write-head range variables declare (semantic tokens) under the custom tag', () => {
		const legend = makeLegend()
		const BT = String.fromCharCode(96)
		const src = `const q = lq${BT}update u in \${t} where u.age > 0 select { age: 1 }${BT}`
		const data = computeSemanticTokens(src, 'lq', legend).data
		const lines = src.split('\n')
		const texts = (type: LqLegend['tokenTypes'][number]): string[] => {
			const idx = legend.tokenTypes.indexOf(type)
			const out: string[] = []
			for (let j = 0; j < data.length; j += 5) {
				if (data[j + 3] === idx)
					out.push(lines[data[j]].slice(data[j + 1], data[j + 1] + data[j + 2]))
			}
			return out
		}
		expect(texts('keyword')).to.include('update')
		expect(texts('variable').filter((t) => t === 'u').length).to.be.greaterThan(0)
		const custom = src.replace('lq`', 'linq`')
		expect(computeSemanticTokens(custom, 'linq', legend).data.length / 5).to.be.greaterThan(0)
		expect(computeSemanticTokens(custom, 'lq', legend).data).to.deep.equal([])
	})

	it('scope is diagnostics parity (completion is a named follow-up)', () => {
		// Decided in lq-parity-finishing task 5.1: the service ships template
		// location + verbatim diagnostics; member completion/hover for
		// single-`from` queries is the `lq-editor-completion` follow-up.
		expect(diagnosticsFor(`const q = lq\`from u in \${users} select u\``, 'f.ts')).to.deep.equal([])
		const errors = diagnosticsFor(
			`const q = lq\`from u in \${users} where x > 0 select u\``,
			'f.ts'
		)
		expect(errors.join('\n')).to.match(/clause 2/)
	})
})
