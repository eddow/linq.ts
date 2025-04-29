import { expect } from 'chai'
import { from } from '../src'

interface User {
	id: number
	name: string
	age: number
	email: string
}

describe('ArrayQuerySource', () => {
	const users: User[] = [
		{ id: 1, name: 'Alice', age: 25, email: 'alice@example.com' },
		{ id: 2, name: 'Bob', age: 30, email: 'bob@example.com' },
		{ id: 3, name: 'Charlie', age: 20, email: 'charlie@example.com' },
		{ id: 4, name: 'David', age: 35, email: 'david@example.com' },
	]

	describe('Basic filtering and projection', () => {
		it('should filter users by age', async () => {
			const results = await from(users)
				.where((u) => u.age > 25)
				.toArray()

			expect(results).to.deep.equal([
				{ id: 2, name: 'Bob', age: 30, email: 'bob@example.com' },
				{ id: 4, name: 'David', age: 35, email: 'david@example.com' },
			])
		})

		it('should project specific fields', async () => {
			const results = await from(users)
				.select((u) => ({ a: u.name, b: u.age }))
				.toArray()

			expect(results).to.deep.equal([
				{ a: 'Alice', b: 25 },
				{ a: 'Bob', b: 30 },
				{ a: 'Charlie', b: 20 },
				{ a: 'David', b: 35 },
			])
		})
	})

	describe('Ordering', () => {
		it('should order by a single field', async () => {
			const results = await from(users)
				.orderBy((u) => u.age)
				.toArray()

			expect(results).to.deep.equal([
				{ id: 3, name: 'Charlie', age: 20, email: 'charlie@example.com' },
				{ id: 1, name: 'Alice', age: 25, email: 'alice@example.com' },
				{ id: 2, name: 'Bob', age: 30, email: 'bob@example.com' },
				{ id: 4, name: 'David', age: 35, email: 'david@example.com' },
			])
		})

		it('should order by a single field in descending order', async () => {
			const results = await from(users)
				.orderByDescending((u) => u.age)
				.toArray()

			expect(results).to.deep.equal([
				{ id: 4, name: 'David', age: 35, email: 'david@example.com' },
				{ id: 2, name: 'Bob', age: 30, email: 'bob@example.com' },
				{ id: 1, name: 'Alice', age: 25, email: 'alice@example.com' },
				{ id: 3, name: 'Charlie', age: 20, email: 'charlie@example.com' },
			])
		})

		it('should order by a transformed field', async () => {
			const results = await from(users)
				.orderBy((u) => u.name.toUpperCase())
				.toArray()

			expect(results).to.deep.equal([
				{ id: 1, name: 'Alice', age: 25, email: 'alice@example.com' },
				{ id: 2, name: 'Bob', age: 30, email: 'bob@example.com' },
				{ id: 3, name: 'Charlie', age: 20, email: 'charlie@example.com' },
				{ id: 4, name: 'David', age: 35, email: 'david@example.com' },
			])
		})

		it('should combine ordering with other operations', async () => {
			const results = await from(users)
				.where((u) => u.age > 20)
				.orderBy((u) => u.name)
				.select((u) => ({ name: u.name, age: u.age }))
				.toArray()

			expect(results).to.deep.equal([
				{ name: 'Alice', age: 25 },
				{ name: 'Bob', age: 30 },
				{ name: 'David', age: 35 },
			])
		})
	})

	describe('First and defaultIfEmpty', () => {
		it('should get first user', async () => {
			const result = await from(users).first()
			expect(result).to.deep.equal(users[0])
		})

		it('should return null for empty query', async () => {
			const result = await from(users)
				.where((u) => u.age > 100)
				.first()
			expect(result).to.be.null
		})

		it('should return default value for empty query', async () => {
			const defaultUser: User = { id: 0, name: 'Default', age: 0, email: 'default@example.com' }
			const result = await from(users)
				.where((u) => u.age > 100)
				.defaultIfEmpty(defaultUser)
			expect(result).to.deep.equal(defaultUser)
		})
	})
})
