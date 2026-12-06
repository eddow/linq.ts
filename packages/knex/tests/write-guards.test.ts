import { WriteOnlyQuerySource } from '@linq.ts/core'
import { expect } from 'chai'
import { provider, type User } from './provider'

function writeCmd(rows: User[] = []) {
	return new WriteOnlyQuerySource<User>({
		runCount: async () => rows.length,
		runRows: async () => rows,
	})
}

describe('knex write-only source guards (2.2)', () => {
	it('join/groupJoin reject write-only inners at composition', () => {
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

	it('set operations reject write-only others at composition', () => {
		const q = provider.from<User>('users')
		const cmd = writeCmd()
		for (const op of ['concat', 'union', 'intersect', 'except'] as const) {
			expect(() => q[op](cmd as never), op).to.throw(/write-only command/)
		}
		for (const op of ['unionBy', 'intersectBy', 'exceptBy'] as const) {
			expect(() => q[op](cmd as never, (u) => u.id), op).to.throw(/write-only command/)
		}
	})

	it('sequenceEqual rejects without executing the write (no toArray)', async () => {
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

	it('client fallback rejects at composition: no SQL runs, write never executes', () => {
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
		// union() composition itself throws synchronously — the deferred
		// client-fallback closure (which would await toRows) is never built.
		expect(() => provider.from<User>('users').union(cmd as never)).to.throw(/write-only command/)
		expect(runs).to.equal(0)
	})

	it('existing valid subquery inputs retain behavior', async () => {
		const active = provider.from<User>('users').where((u) => u.age > 20)
		const rows = await provider
			.from<User>('users')
			.union([{ id: 9, name: 'Zed', age: 50, department: 'HR' }])
			.toArray()
		expect(rows.map((r) => r.name)).to.include('Zed')
		expect(await active.count()).to.equal(4)
	})

	it('mergeFrom with a write-only source is rejected before any mutation', async () => {
		// The sqlite fixture cannot reach the pg-only SQL merge (dialect gate);
		// the source-driven write path is exercised here through mem under the
		// same guard contract, while the knex placement (first statement of
		// compileMergePlan, before SQL compilation) is covered by review.
		const { MemCrudProvider } = await import('@linq.ts/core/provide')
		let runs = 0
		const cmd = new WriteOnlyQuerySource<{ id: number }>({
			runCount: async () => {
				runs++
				return 1
			},
			runRows: async () => {
				runs++
				return [{ id: 1 }]
			},
		})
		const target = MemCrudProvider.instance.from([{ id: 1 }])
		let err: unknown = null
		try {
			await MemCrudProvider.instance.execute(target, {
				kind: 'mergeFrom',
				source: cmd as never,
				match: (t, s) => t.id === s.id,
				whenMatched: () => ({}),
				whenNotMatched: (s) => ({ ...s }),
			})
		} catch (e) {
			err = e
		}
		expect((err as Error).message).to.match(/write-only command/)
		expect(runs).to.equal(0)
	})
})

describe('knex direct write binding (3.1/3.3 sqlite)', () => {
	it('publishes binding with original handle and sqlite returning preflight', async () => {
		const { directCrud } = await import('@linq.ts/core/direct')
		const { getWriteBinding } = await import('@linq.ts/core/direct')
		const dbq = directCrud(provider)
		const users = dbq.table<User>('users')
		const binding = getWriteBinding(users)!
		expect(binding.handle).to.equal('users')
		expect(binding.owner).to.equal(users.owner)
		// sqlite dialect serves returning per the provider's own check.
		expect(binding.supportsReturning()).to.equal(true)
	})

	it('rejects raw roots and foreign targets', async () => {
		const { directCrud } = await import('@linq.ts/core/direct')
		const { getWriteBinding, requireWriteBinding } = await import('@linq.ts/core/direct')
		const raw = provider.from<User>('users')
		expect(getWriteBinding(raw)).to.equal(undefined)
		expect(() => requireWriteBinding(raw, provider.owner, 'update')).to.throw(
			/writable engine root/
		)
		const { MemCrudProvider } = await import('@linq.ts/core/provide')
		const foreign = directCrud(MemCrudProvider.instance).from([{ id: 1 }])
		expect(() => requireWriteBinding(foreign, provider.owner, 'insert')).to.throw(
			/writable engine root|another CUD executor/
		)
	})
})
