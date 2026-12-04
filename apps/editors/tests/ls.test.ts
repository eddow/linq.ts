import { expect } from 'chai'
import { computeSemanticTokens, getConfiguredTag } from '../src/extension'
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
		const legend = { tokenTypes: ['keyword', 'variable'], tokenModifiers: [] as string[] }
		const src = `const q = lq\`from u in \${users} where u.where > 0 select u\``
		const tokens = computeSemanticTokens(src, 'lq', legend).data
		// 3 clause keywords + 1 placeholder; the `where` after `u.` is skipped.
		expect(tokens.length / 5).to.equal(4)
		const custom = `const q = linq\`from u in \${users} select u\``
		expect(computeSemanticTokens(custom, 'linq', legend).data.length / 5).to.be.greaterThan(0)
		expect(computeSemanticTokens(custom, 'lq', legend).data).to.deep.equal([])
		expect(getConfiguredTag()).to.equal('lq')
		expect(getConfiguredTag(() => 'linq')).to.equal('linq')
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
