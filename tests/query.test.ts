import { describe, expect, it } from 'vitest'
import { from } from '../src/query.js'

interface User {
	id: number
	name: string
	age: number
	email: string
}

// Test data
const users: User[] = [
	{ id: 1, name: 'Alice', age: 25, email: 'alice@example.com' },
	{ id: 2, name: 'Bob', age: 30, email: 'bob@example.com' },
	{ id: 3, name: 'Charlie', age: 20, email: 'charlie@example.com' },
	{ id: 4, name: 'David', age: 35, email: 'david@example.com' },
]

describe('LINQ-style query system', () => {
	describe('Basic filtering and projection', () => {
		it('should filter users by age and project specific fields', async () => {
			const results = await from(users)
				.where((u) => u.age > 25)
				.select((u) => ({ name: u.name, age: u.age }))
				.toArray()

			expect(results).toEqual([
				{ name: 'Bob', age: 30 },
				{ name: 'David', age: 35 },
			])
		})
	})

	describe('Chaining multiple operations', () => {
		it('should filter by multiple conditions and transform the results', async () => {
			const results = await from(users)
				.where((u) => u.age > 20)
				.where((u) => u.name.startsWith('A'))
				.select((u) => ({
					id: u.id,
					name: u.name.toUpperCase(),
					isAdult: u.age >= 18,
				}))
				.toArray()

			expect(results).toEqual([
				{
					id: 1,
					name: 'ALICE',
					isAdult: true,
				},
			])
		})
	})

	describe('First result retrieval', () => {
		it('should return the first matching user', async () => {
			const result = await from(users)
				.where((u) => u.age > 30)
				.first()

			expect(result).toEqual({
				id: 4,
				name: 'David',
				age: 35,
				email: 'david@example.com',
			})
		})

		it('should return null when no matches are found', async () => {
			const result = await from(users)
				.where((u) => u.age > 100)
				.first()

			expect(result).toBeNull()
		})
	})

	describe('Empty source handling', () => {
		it('should handle empty arrays correctly', async () => {
			const results = await from([])
				.where(() => true)
				.toArray()

			expect(results).toEqual([])
		})
	})
})
