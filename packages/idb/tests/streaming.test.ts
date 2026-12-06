import './setup'
import { expect } from 'chai'
import type { IndexedDbDiagnostics } from '../src/index'
import { makeProvider, seed, type User } from './helpers'

describe('idb: streaming + ordering/paging', () => {
	it('streams take(n) with early break reading only take(n) records', async () => {
		const diag: IndexedDbDiagnostics = { openCalls: [], scanned: 0, takeLimit: null }
		const provider = makeProvider(undefined, diag)
		await seed(provider)
		// take composes at the cursor level: only take(n) records are read.
		// (age is indexed, so the cursor walks index order: 25, 28, ...).
		const seen: string[] = []
		for await (const u of provider
			.from<User>('users')
			.where((u) => u.age > 20)
			.take(2)) {
			seen.push(u.name)
		}
		expect(seen).to.deep.equal(['Alice', 'David'])
		expect(diag.scanned).to.equal(2)
		expect(diag.takeLimit).to.equal(2)
	})
	it('ordered paging matches in-memory', async () => {
		const provider = makeProvider()
		await seed(provider)
		const rows = await provider
			.from<User>('users')
			.orderBy((u) => u.age)
			.skip(1)
			.take(2)
			.toArray()
		expect(rows.map((r) => r.name)).to.deep.equal(['David', 'Bob'])
	})
})
