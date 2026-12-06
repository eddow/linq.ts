import './setup'
import { expect } from 'chai'
import { makeProvider, seed, type User } from './helpers'

describe('idb: deferred execution', () => {
	it('composing without a terminal opens no transaction (spy on indexedDB.open)', async () => {
		const provider = makeProvider()
		const realOpen = globalThis.indexedDB.open.bind(globalThis.indexedDB)
		let calls = 0
		const g = globalThis as unknown as Record<string, { open: (...a: never[]) => unknown }>
		const orig = g.indexedDB
		g.indexedDB = {
			...(orig as object),
			open: (...a: never[]) => {
				calls++
				return (realOpen as (...a: never[]) => unknown)(...a)
			},
		} as never
		try {
			const q = provider
				.from<User>('users')
				.where((u) => u.age > 25)
				.take(10)
			expect(calls).to.equal(0)
			void q
		} finally {
			g.indexedDB = orig as never
		}
		await seed(provider)
	})
	it('filtered projection equals in-memory result', async () => {
		const provider = makeProvider()
		await seed(provider)
		const rows = await provider
			.from<User>('users')
			.where((u) => u.age > 25)
			.select((u) => u.name)
			.toArray()
		expect(rows).to.deep.equal(['Bob', 'Charlie', 'David'])
	})
})
