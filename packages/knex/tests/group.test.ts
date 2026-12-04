import { expect } from 'chai'
import { provider, type User } from './provider'

describe('Grouping', () => {
	it('should group users by department', async () => {
		const query = provider.from<User>('users').groupBy(
			(user) => user.department,
			(key, entries) => ({
				department: key,
				count: entries.count(),
			})
		)
		const results = await query.toArray()
		expect(results).to.have.length(2)
		expect(results.find((r) => r.department === 'HR')?.count).to.equal(2)
		expect(results.find((r) => r.department === 'IT')?.count).to.equal(2)
	})

	it('should group and aggregate user ages', async () => {
		const query = provider.from<User>('users').groupBy(
			(user) => user.department,
			(key, entries) => ({
				department: key,
				averageAge: entries.avg((user) => user.age),
			})
		)
		const results = await query.toArray()
		expect(results).to.have.length(2)
		expect(results.find((r) => r.department === 'HR')?.averageAge).to.equal(30)
		expect(results.find((r) => r.department === 'IT')?.averageAge).to.equal(29)
	})
})

describe('Aggregation', () => {
	it('should count all users', async () => {
		const query = provider.from<User>('users')
		const count = await query.count()
		expect(count).to.equal(4)
	})

	it('should sum user ages', async () => {
		const query = provider.from<User>('users')
		const sum = await query.sum((user) => user.age)
		expect(sum).to.equal(118)
	})

	it('should calculate average user age', async () => {
		const query = provider.from<User>('users')
		const avg = await query.avg((user) => user.age)
		expect(avg).to.equal(29.5)
	})

	it('should find minimum user age', async () => {
		const query = provider.from<User>('users')
		const min = await query.min((user) => user.age)
		expect(min).to.equal(25)
	})

	it('should find maximum user age', async () => {
		const query = provider.from<User>('users')
		const max = await query.max((user) => user.age)
		expect(max).to.equal(35)
	})
})

describe('First and defaultIfEmpty', () => {
	it('should get first user', async () => {
		const query = provider.from<User>('users')
		const first = await query.first()
		expect(first).to.not.be.null
		expect(first?.name).to.equal('Alice')
	})

	it('should throw for empty query (firstOrDefault returns null)', async () => {
		const query = provider.from<User>('users').where((user) => user.age > 100)
		let err: unknown = null
		try {
			await query.first()
		} catch (e) {
			err = e
		}
		expect((err as Error)?.message).to.match(/no elements/)
		expect(
			await provider
				.from<User>('users')
				.where((user) => user.age > 100)
				.firstOrDefault()
		).to.be.null
	})

	it('should return default value for empty query', async () => {
		const query = provider.from<User>('users').where((user) => user.age > 100)
		const defaultUser: User = { id: 0, name: 'Default', age: 0, department: 'None' }
		const result = await query.defaultIfEmpty(defaultUser).toArray()
		expect(result).to.deep.equal([defaultUser])
	})
})
