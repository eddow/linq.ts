import { expect } from 'chai'
import { clearQueries, executedQueries, provider, type User } from './provider'

describe('query-language-parity: streaming', () => {
	beforeEach(() => {
		clearQueries()
	})

	it('async iteration streams rows without toArray', async () => {
		const names: string[] = []
		for await (const u of provider.from<User>('users').orderBy((u) => u.age)) {
			names.push((u as User).name)
		}
		expect(names).to.deep.equal(['Alice', 'David', 'Bob', 'Charlie'])
		expect(executedQueries).to.have.length(1)
	})

	it('early break closes the cursor without fetching the remainder', async () => {
		const seen: string[] = []
		let count = 0
		for await (const u of provider.from<User>('users').orderBy((u) => u.age)) {
			seen.push((u as User).name)
			if (++count === 2) break
		}
		expect(seen).to.deep.equal(['Alice', 'David'])
		// One cursor statement; the break destroys it instead of draining rows.
		expect(executedQueries).to.have.length(1)
	})

	it('scalar projections unwrap through the stream', async () => {
		const ages: number[] = []
		for await (const a of provider
			.from<User>('users')
			.orderBy((u) => u.age)
			.select((u) => u.age)) {
			ages.push(a as number)
		}
		expect(ages).to.deep.equal([25, 28, 30, 35])
	})
})
