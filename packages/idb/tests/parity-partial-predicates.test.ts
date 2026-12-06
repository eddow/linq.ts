import './setup'
import { from as fromArray } from '@linq.ts/core'
import { expect } from 'chai'
import type { IndexedDbDiagnostics } from '../src/types'
import { makeProvider, seed, type User } from './helpers'

describe('idb: partial predicates parity', () => {
	it('where/count/any/all/first/single/last + defaults + capture', async () => {
		const provider = makeProvider()
		await seed(provider)
		const oracle = fromArray([
			{ id: 1, name: 'Alice', age: 25, department: 'HR' },
			{ id: 2, name: 'Bob', age: 30, department: 'IT' },
			{ id: 3, name: 'Charlie', age: 35, department: 'HR' },
			{ id: 4, name: 'David', age: 28, department: 'IT' },
		])
		expect(
			await provider
				.from<User>('users')
				.where({ department: 'HR' })
				.orderBy((u) => u.id)
				.toArray()
		).to.deep.equal(
			await oracle
				.where({ department: 'HR' })
				.orderBy((u) => u.id)
				.toArray()
		)
		expect(
			await provider.from<User>('users').where({ department: 'HR', age: undefined }).count()
		).to.equal(2)
		expect(await provider.from<User>('users').where({}).count()).to.equal(4)
		expect((await provider.from<User>('users').first({ department: 'IT' })).name).to.equal('Bob')
		expect((await provider.from<User>('users').last({ department: 'IT' })).name).to.equal('David')
		expect((await provider.from<User>('users').single({ name: 'Bob' })).id).to.equal(2)
		expect(await provider.from<User>('users').firstOrDefault({ name: 'Nobody' })).to.equal(null)
		const fb = { id: 9, name: 'Fallback', age: 1, department: 'X' }
		expect(await provider.from<User>('users').firstOrDefault({ name: 'Nobody' }, fb)).to.equal(fb)
		expect(await provider.from<User>('users').any({ department: 'HR' })).to.equal(true)
		expect(await provider.from<User>('users').all({ department: 'HR' })).to.equal(false)
		expect(await provider.from<User>('users').all({})).to.equal(true)
		expect(await provider.from<User>('users').count({ department: 'HR' })).to.equal(2)
		expect(await provider.from<User>('users').longCount({ age: 30 })).to.equal(1)
		// projected shape filtering
		expect(
			await provider
				.from<User>('users')
				.select((u) => ({ label: u.department }))
				.where({ label: 'HR' })
				.count()
		).to.equal(2)
		// capture timing
		const ex = { department: 'HR' }
		const q = provider.from<User>('users').where(ex)
		ex.department = 'IT'
		expect(await q.count()).to.equal(2)
		// indexed equality still uses key range
		const diag: IndexedDbDiagnostics = { openCalls: [], scanned: 0, takeLimit: null }
		const p2 = makeProvider(undefined, diag)
		await seed(p2)
		await p2.from<User>('users').where({ id: 3 }).toArray()
		expect((diag.openCalls[0] as { range: string }).range).to.contain('only(')
	})
})
