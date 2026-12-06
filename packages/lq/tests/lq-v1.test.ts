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
	it('receiver shorthand copies bare fields and computes explicit entries', async () => {
		const q = lq<{
			id: number
			name: string
		}>`from u in ${users} where u.age > 25 select u.{ id, name: u.name.toLowerCase() }`
		const expected = await from(users)
			.where((u) => u.age > 25)
			.select((u) => ({ id: u.id, name: u.name.toLowerCase() }))
			.toArray()
		expect(await q.toArray()).to.deep.equal(expected)
	})
	it('bare receiver field shadows a same-named let binding', async () => {
		const q = lq<{ id: number }>`from u in ${users} let id = 99 select u.{ id }`
		const expected = await from(users)
			.select((u) => ({ id: u.id }))
			.toArray()
		expect(await q.toArray()).to.deep.equal(expected)
	})
	it('receiver shorthand rejects an unknown receiver in the select clause', async () => {
		let err: unknown = null
		try {
			await lq`from u in ${users} select x.{ id }`.toArray()
		} catch (e) {
			err = e
		}
		expect((err as Error).message).to.match(/clause 2 \(select\)/)
		expect((err as Error).message).to.match(/unknown range variable 'x'/)
		expect((err as Error).message).to.match(/x\.\{ id \}/)
	})
	it('receiver shorthand tolerates nested commas and quoted text', async () => {
		const q = lq<{
			id: number
			tag: string
			upper: string
		}>`from u in ${users} where u.age > 20 select u.{ id, tag: u.age > 20 ? 'a,b' : 'c', upper: u.name.toUpperCase() }`
		expect(await q.toArray()).to.deep.equal([
			{ id: 1, tag: 'a,b', upper: 'ALICE' },
			{ id: 2, tag: 'a,b', upper: 'BOB' },
			{ id: 3, tag: 'a,b', upper: 'CHARLIE' },
			{ id: 4, tag: 'a,b', upper: 'DAVID' },
		])
	})
	it('receiver shorthand stays lazy until a terminal executes', async () => {
		const rows = [{ id: 1, name: 'Alice' }]
		const q = lq<{ id: number }>`from u in ${rows} select u.{ id }`
		rows.push({ id: 2, name: 'Bob' })
		expect(await q.toArray()).to.deep.equal([{ id: 1 }, { id: 2 }])
	})
})
