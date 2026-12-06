import './setup'
import { expect } from 'chai'
import { makeProvider, seed, type User } from './helpers'

describe('idb: writes + schema + missing global', () => {
	it('insert then query round-trip preserves keyPath keys', async () => {
		const provider = makeProvider()
		await seed(provider)
		const t = provider.store<User>('users')
		await provider.execute(t, {
			kind: 'insert',
			rows: [{ id: 9, name: 'Zed', age: 99, department: 'X' }],
		})
		const rows = await provider
			.from<User>('users')
			.orderBy((u) => u.id)
			.toArray()
		expect(rows.map((r) => r.id)).to.deep.equal([1, 2, 3, 4, 9])
		await provider.execute(t, { kind: 'update', match: { id: 9 }, patch: { age: 100 } })
		expect(
			(
				await provider
					.from<User>('users')
					.where((u) => u.id === 9)
					.toArray()
			)[0].age
		).to.equal(100)
		await provider.execute(t, { kind: 'delete', match: { id: 9 } })
		expect(await provider.from<User>('users').count()).to.equal(4)
	})
	it('multi-store / mergeFrom rejected explicitly', async () => {
		const provider = makeProvider()
		await seed(provider)
		const t = provider.store<User>('users')
		try {
			await provider.execute(t, {
				kind: 'mergeFrom',
				source: provider.from<User>('users'),
				match: (a: User, b: User) => a.id === b.id,
				whenMatched: () => ({}),
			} as never)
			expect.fail('should throw')
		} catch (e) {
			expect(String((e as Error).message)).to.contain('multi-store')
		}
	})
	it('missing store/index errors name the expected schema entry', async () => {
		const provider = makeProvider()
		try {
			provider.from<User>('nope')
			expect.fail('should throw')
		} catch (e) {
			expect(String((e as Error).message)).to.contain("store 'nope' is not declared")
		}
		await seed(provider)
	})
	it('missing indexedDB global throws the documented message', async () => {
		const g = globalThis as unknown as Record<string, unknown>
		const savedIdb = g.indexedDB
		const savedRange = g.IDBKeyRange
		g.indexedDB = undefined
		g.IDBKeyRange = undefined
		try {
			const { IndexedDbProvider } = await import('../src/index')
			const p = new IndexedDbProvider({ dbName: 'x', stores: { users: { keyPath: 'id' } } })
			try {
				await p.from<{ id: number }>('users').toArray()
				expect.fail('should throw')
			} catch (e) {
				expect(String((e as Error).message)).to.contain('IndexedDB is unavailable')
			}
		} finally {
			g.indexedDB = savedIdb
			g.IDBKeyRange = savedRange
		}
	})
})
