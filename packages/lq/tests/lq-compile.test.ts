import { from } from '@linq.ts/core'
import { expect } from 'chai'
import lq from '../src/index'
import { compileSource, validateSource } from '../src/plugin'

// File samples embed raw lq`...` templates without nesting template literals (BT === '`').
const BT = '/*`*/'.slice(2, 3)

function lqFile(body: string): string {
	return `const q = lq${BT}${body}${BT}`
}

/** Evaluate emitted code with `from` + placeholder values in scope. */
async function runCompiled(code: string, scope: Record<string, unknown>): Promise<unknown[]> {
	const names = Object.keys(scope)
	// eslint-disable-next-line @typescript-eslint/no-implied-eval
	const fn = new Function('from', ...names, `return (${code}).toArray()`) as (
		...args: unknown[]
	) => Promise<unknown[]>
	return fn(from, ...names.map((n) => scope[n]))
}

describe('lq-compile parity (emitted calls === runtime tag rows)', () => {
	const users = [
		{ name: 'a', age: 20, deptId: 1 },
		{ name: 'b', age: 30, deptId: 2 },
		{ name: 'c', age: 40, deptId: 99 },
	]
	const depts = [
		{ id: 1, name: 'x' },
		{ id: 2, name: 'y' },
	]
	async function check(
		body: string,
		scope: Record<string, unknown>,
		runtime: () => Promise<unknown[]>
	): Promise<void> {
		const [compiled] = compileSource(lqFile(body), 'f.ts')
		expect(compiled, `should compile: ${body}`).to.not.equal(undefined)
		const [emitted, expected] = await Promise.all([runCompiled(compiled.code, scope), runtime()])
		expect(emitted).to.deep.equal(expected)
	}

	it('second-from selectMany', async () => {
		const customers = [
			{ name: 'a', orders: [{ total: 1 }, { total: 2 }] },
			{ name: 'b', orders: [{ total: 3 }] },
		]
		await check('from c in ${customers} from o in c.orders select o.total', { customers }, () =>
			Promise.resolve(
				from(customers)
					.selectMany((c) => c.orders)
					.select((o) => o.total)
					.toArray()
			)
		)
	})

	it('let inline expansion', async () => {
		await check('from u in ${users} let a = u.age + 1 where a > 21 select a', { users }, () =>
			Promise.resolve(
				from(users)
					.where((u) => u.age + 1 > 21)
					.select((u) => u.age + 1)
					.toArray()
			)
		)
	})

	it('inner join', async () => {
		await check(
			'from u in ${users} join d in ${depts} on u.deptId equals d.id select { user: u.name, dept: d.name }',
			{ users, depts },
			() =>
				Promise.resolve(
					from(users)
						.join(
							depts,
							(u) => u.deptId,
							(d: { id: number }) => d.id,
							(u, d) => ({ user: u.name, dept: d!.name })
						)
						.toArray()
				)
		)
	})

	it('groupJoin', async () => {
		await check(
			'from u in ${users} join d in ${depts} on u.deptId equals d.id into g select { name: u.name, n: g.count() }',
			{ users, depts },
			() =>
				Promise.resolve(
					from(users)
						.groupJoin(
							depts,
							(u) => u.deptId,
							(d: { id: number }) => d.id,
							(o, g) => ({ name: (o as { name: string }).name, n: g.count() })
						)
						.toArray()
				)
		)
	})

	it('group by into continuation', async () => {
		await check(
			'from u in ${users} group u by u.deptId into g select { dept: g.key, n: g.count() }',
			{ users },
			() =>
				Promise.resolve(
					from(users)
						.groupBy(
							(u) => u.deptId,
							(key, entries) => ({ dept: key, n: entries.count() })
						)
						.toArray()
				)
		)
	})

	it('left join via DefaultIfEmpty', async () => {
		await check(
			'from u in ${users} join d in ${depts} on u.deptId equals d.id into g from d in g.DefaultIfEmpty() select { name: u.name, dept: d?.name ?? null }',
			{ users, depts },
			() =>
				Promise.resolve(
					from(users)
						.join(
							depts,
							(u) => u.deptId,
							(d: { id: number }) => d.id,
							(u, d) => ({ name: u.name, dept: d?.name ?? null }),
							'left'
						)
						.toArray()
				)
		)
	})

	it('select into continuation', async () => {
		await check(
			'from u in ${users} where u.age > 20 select u.age into a select a + 1',
			{ users },
			() =>
				Promise.resolve(
					from(users)
						.where((u) => u.age > 20)
						.select((u) => u.age)
						.select((a) => a + 1)
						.toArray()
				)
		)
	})

	it('fused where + orderby + join + select', async () => {
		await check(
			'from u in ${users} where u.age > 20 join d in ${depts} on u.deptId equals d.id select d.name',
			{ users, depts },
			() =>
				Promise.resolve(
					from(users)
						.where((u) => u.age > 20)
						.join(
							depts,
							(u) => u.deptId,
							(d: { id: number }) => d.id,
							(_o, i) => i!.name
						)
						.toArray()
				)
		)
	})

	it('where after select into falls back to the runtime tag', async () => {
		const src = lqFile(
			'from u in ${users} where u.age > 25 select u.age into a where a > 30 select a'
		)
		expect(validateSource(src, 'f.ts')).to.deep.equal([])
		expect(compileSource(src, 'f.ts')).to.deep.equal([])
	})

	it('join after select into falls back to the runtime tag', async () => {
		const src = lqFile(
			'from u in ${users} select u into a join d in ${depts} on a.deptId equals d.id select d.name'
		)
		expect(validateSource(src, 'f.ts')).to.deep.equal([])
		expect(compileSource(src, 'f.ts')).to.deep.equal([])
	})

	it('where after group into falls back to the runtime tag', async () => {
		const src = lqFile(
			'from u in ${users} group u by u.deptId into g where g.key > 1 select { dept: g.key, n: g.count() }'
		)
		expect(validateSource(src, 'f.ts')).to.deep.equal([])
		expect(compileSource(src, 'f.ts')).to.deep.equal([])
	})

	it('receiver shorthand compiles to the ordinary object emission', async () => {
		const users = [
			{ name: 'a', age: 20, deptId: 1 },
			{ name: 'b', age: 30, deptId: 2 },
		]
		await check(
			'from u in ${users} where u.age > 25 select u.{ name, age: u.age + 1 }',
			{ users },
			() =>
				Promise.resolve(
					from(users)
						.where((u) => u.age > 25)
						.select((u) => ({ name: u.name, age: u.age + 1 }))
						.toArray()
				)
		)
	})

	it('receiver shorthand with a bound placeholder validates and falls back like the expanded form', async () => {
		// Value placeholders in expression position are runtime-tag shapes by
		// design (the static gate rejects NUL markers): both forms validate
		// clean, both fall back to the runtime tag, and runtime rows match.
		const bodies = [
			'from u in ${users} where u.age > ${min} select u.{ name }',
			'from u in ${users} where u.age > ${min} select { name: u.name }',
		]
		for (const body of bodies) {
			expect(validateSource(lqFile(body), 'f.ts'), body).to.deep.equal([])
			expect(compileSource(lqFile(body), 'f.ts'), body).to.deep.equal([])
		}
		const users = [
			{ name: 'a', age: 20 },
			{ name: 'b', age: 30 },
		]
		const min = 25
		const short = await lq<{
			name: string
		}>`from u in ${users} where u.age > ${min} select u.{ name }`.toArray()
		const expanded = await lq<{
			name: string
		}>`from u in ${users} where u.age > ${min} select { name: u.name }`.toArray()
		expect(short).to.deep.equal(expanded)
		expect(expanded).to.deep.equal([{ name: 'b' }])
	})

	it('joined receiver shorthand compiles to the ordinary join emission', async () => {
		const users = [
			{ name: 'a', age: 20, deptId: 1 },
			{ name: 'b', age: 30, deptId: 2 },
		]
		const depts = [
			{ id: 1, name: 'x' },
			{ id: 2, name: 'y' },
		]
		await check(
			'from u in ${users} join d in ${depts} on u.deptId equals d.id select u.{ user: u.name, dept: d.name }',
			{ users, depts },
			() =>
				Promise.resolve(
					from(users)
						.join(
							depts,
							(u) => u.deptId,
							(d: { id: number }) => d.id,
							(u, d) => ({ user: u.name, dept: d!.name })
						)
						.toArray()
				)
		)
	})

	it('duplicate output fields fail validation in both forms', () => {
		for (const body of [
			'from u in ${users} select u.{ name, name: u.name }',
			'from u in ${users} select { name: u.name, name: u.name }',
		]) {
			expect(validateSource(lqFile(body), 'f.ts').join('\n'), body).to.match(
				/duplicate output field 'name'/
			)
			expect(compileSource(lqFile(body), 'f.ts'), body).to.deep.equal([])
		}
	})
})
