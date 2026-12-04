import { from } from '@linq.ts/core'
import { expect } from 'chai'
import lq from '../src/index'

const customers = [
	{ id: 1, name: 'Ann', orders: [{ total: 10 }, { total: 20 }] },
	{ id: 2, name: 'Bob', orders: [{ total: 5 }] },
]
const users = [
	{ id: 1, name: 'Alice', age: 25, deptId: 1 },
	{ id: 2, name: 'Bob', age: 30, deptId: 2 },
	{ id: 3, name: 'NoDept', age: 40, deptId: 99 },
]
const depts = [
	{ id: 1, name: 'HR' },
	{ id: 2, name: 'IT' },
]

describe('lq v2 (Array)', () => {
	it('let inline expansion', async () => {
		const q = lq<number>`from u in ${users} let a = u.age + 1 where a > 26 select a`
		expect(await q.toArray()).to.deep.equal([31, 41])
	})
	it('second-from selectMany over member', async () => {
		const q = lq<number>`from c in ${customers} from o in c.orders select o.total`
		const expected = await from(customers)
			.selectMany((c) => c.orders)
			.select((o) => o.total)
			.toArray()
		expect(await q.toArray()).to.deep.equal(expected)
	})
	it('inner join matches method syntax', async () => {
		const q = lq<string>`from u in ${users} join d in ${depts} on u.deptId equals d.id select d.name`
		const expected = await from(users)
			.join(
				depts,
				(u) => u.deptId,
				(d) => d.id,
				(_o, i) => i.name
			)
			.toArray()
		expect(await q.toArray()).to.deep.equal(expected)
	})
	it('groupJoin form', async () => {
		const q = lq<{
			name: string
			n: number
		}>`from u in ${users} join d in ${depts} on u.deptId equals d.id into g select { name: u.name, n: g.count() }`
		const expected = await from(users)
			.groupJoin(
				depts,
				(u) => u.deptId,
				(d) => d.id,
				(o, g) => ({
					name: (o as unknown as { name: string }).name,
					n: (g as unknown as { count(): number }).count(),
				})
			)
			.toArray()
		expect(await q.toArray()).to.deep.equal(expected)
	})
	it('group by into continuation', async () => {
		const q = lq<{
			dept: number
			n: number
		}>`from u in ${users} group u by u.deptId into g select { dept: g.key, n: g.count() }`
		const expected = await from(users)
			.groupBy(
				(u) => u.deptId,
				(key, items) => ({ dept: key, n: items.count() })
			)
			.toArray()
		const sort = (rows: unknown[]) =>
			[...rows].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))
		expect(sort(await q.toArray())).to.deep.equal(sort(expected))
	})
	it('left join via DefaultIfEmpty', async () => {
		const q = lq<{
			name: string
			dept: string | null
		}>`from u in ${users} join d in ${depts} on u.deptId equals d.id into g from d in g.DefaultIfEmpty() select { name: u.name, dept: d?.name ?? null }`
		const rows = (await q.toArray()) as { name: string; dept: string | null }[]
		expect(rows.find((r) => r.name === 'NoDept')).to.deep.equal({ name: 'NoDept', dept: null })
		expect(rows).to.have.length(3)
	})
})
