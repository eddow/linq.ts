import { WriteOnlyQuerySource } from '@linq.ts/core'
import { expect } from 'chai'
import { makeProvider, seed, type User } from './helpers'

function writeCmd(rows: User[] = []) {
	return new WriteOnlyQuerySource<User>({
		runCount: async () => rows.length,
		runRows: async () => rows,
	})
}

describe('idb write-only source guards (2.3)', () => {
	it('join/groupJoin reject write-only inners at composition', async () => {
		const provider = makeProvider()
		await seed(provider)
		const q = provider.from<User>('users')
		const cmd = writeCmd()
		expect(() =>
			q.join(
				cmd as never,
				(o) => o.id,
				(i: User) => i.id,
				(o) => o
			)
		).to.throw(/write-only command/)
		expect(() =>
			q.groupJoin(
				cmd as never,
				(o) => o.id,
				(i: User) => i.id,
				(o) => o
			)
		).to.throw(/write-only command/)
	})

	it('set operations reject write-only others at composition', async () => {
		const provider = makeProvider()
		await seed(provider)
		const q = provider.from<User>('users')
		const cmd = writeCmd()
		for (const op of ['concat', 'union', 'intersect', 'except'] as const) {
			expect(() => q[op](cmd as never), op).to.throw(/write-only command/)
		}
		for (const op of ['unionBy', 'intersectBy', 'exceptBy'] as const) {
			expect(() => q[op](cmd as never, (u) => u.id), op).to.throw(/write-only command/)
		}
	})

	it('sequenceEqual rejects without executing the write', async () => {
		const provider = makeProvider()
		await seed(provider)
		let runs = 0
		const cmd = new WriteOnlyQuerySource<User>({
			runCount: async () => {
				runs++
				return 1
			},
			runRows: async () => {
				runs++
				return []
			},
		})
		let err: unknown = null
		try {
			await provider.from<User>('users').sequenceEqual(cmd as never)
		} catch (e) {
			err = e
		}
		expect((err as Error).message).to.match(/write-only command/)
		expect(runs).to.equal(0)
	})

	it('deferred op closures reject at pull time without touching the store', async () => {
		// Belt-and-braces: even a closure built around a write source
		// (bypassing composition guards) rejects inside materializeOther
		// before any toArray execution.
		const { materializeOther } = await import('../src/ops')
		let runs = 0
		const cmd = new WriteOnlyQuerySource<User>({
			runCount: async () => {
				runs++
				return 1
			},
			runRows: async () => {
				runs++
				return []
			},
		})
		let err: unknown = null
		try {
			await materializeOther(cmd)
		} catch (e) {
			err = e
		}
		expect((err as Error).message).to.match(/write-only command/)
		expect(runs).to.equal(0)
	})

	it('mergeFrom CUD rejects a write-only source before mutation', async () => {
		const provider = makeProvider()
		await seed(provider)
		const target = provider.store<User>('users')
		let runs = 0
		const cmd = new WriteOnlyQuerySource<User>({
			runCount: async () => {
				runs++
				return 1
			},
			runRows: async () => {
				runs++
				return []
			},
		})
		let err: unknown = null
		try {
			await provider.execute(target, {
				kind: 'mergeFrom',
				source: cmd as never,
				match: (t, s) => t.id === s.id,
				whenMatched: () => ({}),
				whenNotMatched: (s) => ({ ...s }),
			})
		} catch (e) {
			err = e
		}
		// idb rejects mergeFrom outright, but the write-specific guard fires first.
		expect((err as Error).message).to.match(/write-only command/)
		expect(runs).to.equal(0)
	})

	it('existing valid inputs still match memory results', async () => {
		const provider = makeProvider()
		await seed(provider)
		const q = provider.from<User>('users')
		expect(await q.count()).to.equal(4)
		expect(await q.union([{ id: 9, name: 'Zed', age: 50, department: 'HR' }]).count()).to.equal(5)
		expect(await q.sequenceEqual(q)).to.equal(true)
	})
})

describe('lq CUD idb integration (4.5 scoped)', () => {
	it('insert/update/delete round-trip through LQ writes', async () => {
		const { makeProvider, seed } = await import('./helpers')
		const { directCrud } = await import('@linq.ts/core/direct')
		const { default: lq } = await import('../../lq/src/index')
		const provider = makeProvider()
		await seed(provider)
		const dbq = directCrud(provider)
		const t = dbq.store<{ id: number; name: string; age: number; department: string }>('users')
		const ins = (lq as never as (
			s: TemplateStringsArray,
			...v: unknown[]
		) => {
			count(): Promise<number>
		})`insert in ${t} select { id: ${9}, name: 'Zed', age: 50, department: 'HR' }`
		expect(await ins.count()).to.equal(1)
		const upd = (lq as never as (
			s: TemplateStringsArray,
			...v: unknown[]
		) => {
			toArray(): Promise<{ name: string }[]>
		})`update u in ${t} where u.id === ${9} select { age: 51 }`
		expect((await upd.toArray())[0].name).to.equal('Zed')
		const del = (lq as never as (
			s: TemplateStringsArray,
			...v: unknown[]
		) => { count(): Promise<number> })`delete u in ${t} where u.id === ${9}`
		expect(await del.count()).to.equal(1)
	})
})

describe('idb direct write binding (3.1/3.3)', () => {
	it('publishes binding from composed store roots with returning support', async () => {
		const { directCrud } = await import('@linq.ts/core/direct')
		const { getWriteBinding, requireWriteBinding } = await import('@linq.ts/core/direct')
		const raw = makeProvider()
		await seed(raw)
		const dbq = directCrud(raw)
		const users = dbq.store<User>('users')
		const binding = getWriteBinding(users)!
		expect(binding.handle).to.equal('users')
		expect(binding.owner).to.equal(users.owner)
		expect(binding.supportsReturning()).to.equal(true)
		expect(
			await binding.execute({ kind: 'update', match: { id: 1 }, patch: { age: 26 } })
		).to.equal(1)
		// raw store roots carry no binding; EFL/third-party roots fail explicitly.
		expect(getWriteBinding(raw.store<User>('users'))).to.equal(undefined)
		expect(() => requireWriteBinding(raw.store<User>('users'), raw.owner, 'update')).to.throw(
			/writable engine root/
		)
	})
})
