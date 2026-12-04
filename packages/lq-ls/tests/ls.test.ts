import { expect } from 'chai'
import { diagnosticsFor, findLqTemplates, LqServerPlugin } from '../src/index'

describe('lq-language-server', () => {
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
		expect(
			diagnosticsFor(`const q = lq\`from u in \${users} select u\``, 'f.ts')
		).to.deep.equal([])
	})
	it('plugin object exposes the server surface', () => {
		expect(LqServerPlugin.name).to.equal('lq-language-server')
	})
})
