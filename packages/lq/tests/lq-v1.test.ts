import { from } from '@linq.ts/core'
import { expect } from 'chai'
import lq from '../src/index'

const users = [
	{ id: 1, name: 'Alice', age: 25, dept: 'HR' },
	{ id: 2, name: 'Bob', age: 30, dept: 'IT' },
	{ id: 3, name: 'Charlie', age: 35, dept: 'HR' },
	{ id: 4, name: 'David', age: 28, dept: 'IT' },
]

describe('lq core (Array)', () => {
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
	it('orderby ascending is the default direction', async () => {
		const q = lq<string>`from u in ${users} orderby u.age ascending select u.name`
		const expected = await from(users)
			.orderBy((u) => u.age)
			.select((u) => u.name)
			.toArray()
		expect(await q.toArray()).to.deep.equal(expected)
	})
	it('orderby supports three keys', async () => {
		const q = lq<string>`from u in ${users} orderby u.dept, u.age descending, u.name select u.name`
		const expected = await from(users)
			.orderBy((u) => u.dept)
			.thenByDescending((u) => u.age)
			.thenBy((u) => u.name)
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
})
