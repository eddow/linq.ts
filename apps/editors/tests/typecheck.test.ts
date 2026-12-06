import { expect } from 'chai'
import { analyzeSingleFrom, checkSingleFromTemplate, type ElementProps } from '../src/typecheck'

const BT = String.fromCharCode(96)
const users = new Map<string, string>([
	['name', 'string'],
	['age', 'number'],
])
const resolveUsers = (i: number): ElementProps | null => (i === 0 ? users : null)

describe('lq-editor typecheck (single-from)', () => {
	it('resolves in-${src} element type and binds the range var', () => {
		const plan = analyzeSingleFrom('from u in ${users} where u.age > 0 select u')
		expect(plan?.rangeVar).to.equal('u')
		expect(plan?.sourceIndex).to.equal(0)
		expect(plan?.fragments.map((f) => f.kind)).to.deep.equal(['where', 'select'])
	})
	it('reports unknown members with the runtime error-string shape', () => {
		const diags = checkSingleFromTemplate(
			"from u in ${users} where u.nam != 'x' select u",
			resolveUsers
		)
		expect(diags).to.have.length(1)
		expect(diags[0].message).to.match(
			/lq: clause 2 \(where\) unknown range variable 'u\.nam' \(visible: u\)/
		)
	})
	it('flags comparison mismatches naming both types, skips placeholders', () => {
		const bad = checkSingleFromTemplate(
			"from u in ${users} where u.age != 'Finance' select u",
			resolveUsers
		)
		expect(bad).to.have.length(1)
		expect(bad[0].message).to.match(/type mismatch: number vs string/)
		const opaque = checkSingleFromTemplate(
			'from u in ${users} where u.age != ${threshold} select u',
			resolveUsers
		)
		expect(opaque).to.deep.equal([])
	})
	it('passes clean templates and skips out-of-scope shapes', () => {
		expect(
			checkSingleFromTemplate('from u in ${users} where u.age > 0 select u.name', resolveUsers)
		).to.deep.equal([])
		// join/group/multi-from are out of scope: no diagnostics, never crashes
		expect(
			checkSingleFromTemplate(
				'from u in ${a} join d in ${b} on u.id equals d.id select u',
				resolveUsers
			)
		).to.deep.equal([])
		expect(
			checkSingleFromTemplate('from g in ${rows} group u by u.dept into g select g', resolveUsers)
		).to.deep.equal([])
		expect(
			checkSingleFromTemplate('from a in ${x} from b in a.items select b', resolveUsers)
		).to.deep.equal([])
		// unresolved placeholder: skip
		expect(
			checkSingleFromTemplate("from u in ${users} where u.nam != 'x' select u", () => null)
		).to.deep.equal([])
		void BT
	})
	it('expands receiver shorthand so unknown members report like the object form', () => {
		const diags = checkSingleFromTemplate('from u in ${users} select u.{ nam }', resolveUsers)
		expect(diags).to.have.length(1)
		expect(diags[0].message).to.match(
			/lq: clause 2 \(select\) unknown range variable 'u\.nam' \(visible: u\)/
		)
		expect(
			checkSingleFromTemplate('from u in ${users} select u.{ name, age: u.age + 1 }', resolveUsers)
		).to.deep.equal([])
		// A receiver that is not the range var is not expanded here: the
		// syntax validator (validateSource) owns that diagnostic.
		expect(
			checkSingleFromTemplate('from u in ${users} select x.{ id }', resolveUsers)
		).to.deep.equal([])
	})
})
