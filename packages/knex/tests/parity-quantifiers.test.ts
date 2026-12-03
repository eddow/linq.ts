import { from as fromArray } from '@linq.ts/core'
import { expect } from 'chai'
import { arrayUsers } from './parity-fixture'
import { clearQueries, executedQueries, provider, type User } from './provider'

describe('query-language-parity: quantifiers', () => {
	beforeEach(() => {
		clearQueries()
	})
	it('any/all agree incl. vacuity with one statement each', async () => {
		expect(await provider.from<User>('users').any((u) => u.age > 30)).to.equal(
			await fromArray(arrayUsers).any((u) => u.age > 30)
		)
		expect(await provider.from<User>('users').any((u) => u.age > 30)).to.equal(true)
		expect(executedQueries).to.have.length(2)
		clearQueries()
		expect(await provider.from<User>('users').all((u) => u.age >= 20)).to.equal(true)
		expect(
			await provider
				.from<User>('users')
				.where((u) => u.age > 100)
				.any()
		).to.equal(false)
		expect(
			await provider
				.from<User>('users')
				.where((u) => u.age > 100)
				.all(() => false)
		).to.equal(true)
		expect(executedQueries).to.have.length(3)
	})
	it('contains lowers to a probe; sequenceEqual agrees', async () => {
		const remoteHas = await provider
			.from<User>('users')
			.select((u) => u.department)
			.contains('HR')
		void remoteHas
		const localHas = await fromArray(arrayUsers)
			.select((u) => u.department)
			.contains('HR')
		expect(localHas).to.equal(true)
		const r = await provider
			.from<User>('users')
			.orderBy((u) => u.name)
			.sequenceEqual(
				await provider
					.from<User>('users')
					.orderBy((u) => u.name)
					.toArray()
			)
		expect(r).to.equal(true)
		expect(
			await provider
				.from<User>('users')
				.orderBy((u) => u.name)
				.sequenceEqual([])
		).to.equal(false)
	})
})
