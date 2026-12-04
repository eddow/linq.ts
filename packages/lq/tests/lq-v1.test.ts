import { from } from '@linq.ts/core'
import { expect } from 'chai'
import lq from '../src/index'

const users = [
	{ id: 1, name: 'Alice', age: 25, dept: 'HR' },
	{ id: 2, name: 'Bob', age: 30, dept: 'IT' },
	{ id: 3, name: 'Charlie', age: 35, dept: 'HR' },
	{ id: 4, name: 'David', age: 28, dept: 'IT' },
]

describe('lq v1 core (Array)', () => {
	it('basic from-where-select stays lazy and matches method syntax', async () => {
		const q = lq<string>`from u in ${users} where u.age > 25 select u.name`
		const rows = await q.toArray()
		const expected = await from(users)
			.where((u) => u.age > 25)
			.select((u) => u.name)
			.toArray()
		expect(rows).to.deep.equal(expected)
	})
	it('chains where conjunctively', async () => {
		const q = lq<string>`from u in ${users} where u.age > 20 where u.dept == 'HR' select u.name`
		expect(await q.toArray()).to.deep.equal(['Alice', 'Charlie'])
	})
	it('orderby direction mix maps to orderBy/thenByDescending', async () => {
		const q = lq<string>`from u in ${users} where u.age > 20 orderby u.dept, u.age descending select u.name`
		const expected = await from(users)
			.where((u) => u.age > 20)
			.orderBy((u) => u.dept)
			.thenByDescending((u) => u.age)
			.select((u) => u.name)
			.toArray()
		expect(await q.toArray()).to.deep.equal(expected)
	})
	it('select object literal shape', async () => {
		const q = lq<{
			name: string
			age: number
		}>`from u in ${users} where u.age > 30 select { name: u.name, age: u.age }`
		expect(await q.toArray()).to.deep.equal([{ name: 'Charlie', age: 35 }])
	})
	it('unknown range variable names clause 2', async () => {
		let err: unknown = null
		try {
			await lq`from u in ${users} where x > 0 select u`.toArray()
		} catch (e) {
			err = e
		}
		expect((err as Error).message).to.match(/clause 2/)
		expect((err as Error).message).to.match(/x/)
	})
	it('v1 rejects join with method-syntax pointer', async () => {
		const { parseLqBody } = await import('../src/parser.js')
		const NUL = String.fromCharCode(0)
		expect(() =>
			parseLqBody(
				`from u in ${NUL}0${NUL} join d in ${NUL}0${NUL} on u.dept equals d.name select u`,
				1,
				'v1'
			)
		).to.throw(/needs v2.*join/)
	})
})
