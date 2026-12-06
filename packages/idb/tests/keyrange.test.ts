import './setup'
import { expect } from 'chai'
import type { IndexedDbDiagnostics } from '../src/index'
import { makeProvider, seed, type User } from './helpers'

describe('idb: key-range pushdown', () => {
	it('key equality uses only() on the store cursor', async () => {
		const diag: IndexedDbDiagnostics = { openCalls: [], scanned: 0, takeLimit: null }
		const provider = makeProvider(undefined, diag)
		await seed(provider)
		const rows = await provider
			.from<User>('users')
			.where((u) => u.id === 3)
			.toArray()
		expect(rows).to.deep.equal([{ id: 3, name: 'Charlie', age: 35, department: 'HR' }])
		expect(diag.openCalls).to.have.length(1)
		expect(diag.openCalls[0].index).to.equal(null)
		expect(diag.openCalls[0].range).to.contain('only(')
	})
	it('range on declared index uses bound() with index cursor', async () => {
		const diag: IndexedDbDiagnostics = { openCalls: [], scanned: 0, takeLimit: null }
		const provider = makeProvider(undefined, diag)
		await seed(provider)
		const rows = await provider
			.from<User>('users')
			.where((u) => u.age >= 28 && u.age < 35)
			.orderBy((u) => u.age)
			.toArray()
		expect(rows.map((r) => r.name)).to.deep.equal(['David', 'Bob'])
		expect(diag.openCalls).to.have.length(1)
		expect(diag.openCalls[0].index).to.equal('by-age')
		expect(diag.openCalls[0].range).to.contain('bound(')
	})
	it('non-indexed predicate falls back to full scan with memory parity', async () => {
		const diag: IndexedDbDiagnostics = { openCalls: [], scanned: 0, takeLimit: null }
		const provider = makeProvider(undefined, diag)
		await seed(provider)
		// department has no index and is not the keyPath: full-store scan.
		const rows = await provider
			.from<User>('users')
			.where((u) => u.department !== 'HR')
			.toArray()
		expect(rows).to.deep.equal([
			{ id: 2, name: 'Bob', age: 30, department: 'IT' },
			{ id: 4, name: 'David', age: 28, department: 'IT' },
		])
		expect(diag.openCalls).to.have.length(1)
		expect(diag.openCalls[0].index).to.equal(null)
		expect(diag.openCalls[0].range).to.equal(null)
	})
})
