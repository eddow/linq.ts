import knex, { type Knex } from 'knex'
import { KnexQueryProvider } from '../src'

interface User {
	id: number
	name: string
	age: number
	email: string
}

describe('KnexQueryProvider', () => {
	let db: Knex
	let provider: KnexQueryProvider

	beforeEach(async () => {
		// Create an in-memory SQLite database for testing
		db = knex({
			client: 'sqlite3',
			connection: {
				filename: ':memory:',
			},
			useNullAsDefault: true,
		})

		// Create users table
		await db.schema.createTable('users', (table: Knex.TableBuilder) => {
			table.increments('id').primary()
			table.string('name')
			table.integer('age')
			table.string('email')
		})

		// Insert test data
		await db('users').insert([
			{ id: 1, name: 'Alice', age: 25, email: 'alice@example.com' },
			{ id: 2, name: 'Bob', age: 30, email: 'bob@example.com' },
			{ id: 3, name: 'Charlie', age: 20, email: 'charlie@example.com' },
			{ id: 4, name: 'David', age: 35, email: 'david@example.com' },
		])

		provider = new KnexQueryProvider(db)
	})

	afterEach(async () => {
		await db.destroy()
	})
	describe('Basic filtering and projection', () => {
		it('should filter users by age', async () => {
			const results = await provider
				.from<User>('users')
				.where((u) => u.age > 25)
				.toArray()

			expect(results).toEqual([
				{ id: 2, name: 'Bob', age: 30, email: 'bob@example.com' },
				{ id: 4, name: 'David', age: 35, email: 'david@example.com' },
			])
		})

		it('should project specific fields', async () => {
			const results = await provider
				.from<User>('users')
				.select((u) => ({ a: u.name, b: u.age }))
				.toArray()

			expect(results).toEqual([
				{ a: 'Alice', b: 25 },
				{ a: 'Bob', b: 30 },
				{ a: 'Charlie', b: 20 },
				{ a: 'David', b: 35 },
			])
		})
	})

	describe('Chaining multiple operations', () => {
		it('should filter by multiple conditions and transform the results', async () => {
			const results = await provider
				.from<User>('users')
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
			const result = await provider
				.from<User>('users')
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
			const result = await provider
				.from<User>('users')
				.where((u) => u.age > 100)
				.first()

			expect(result).toBeNull()
		})
	})

	describe('Ordering', () => {
		it('should order by a single field', async () => {
			const results = await provider
				.from<User>('users')
				.orderBy((u) => u.age)
				.toArray()

			expect(results).toEqual([
				{ id: 3, name: 'Charlie', age: 20, email: 'charlie@example.com' },
				{ id: 1, name: 'Alice', age: 25, email: 'alice@example.com' },
				{ id: 2, name: 'Bob', age: 30, email: 'bob@example.com' },
				{ id: 4, name: 'David', age: 35, email: 'david@example.com' },
			])
		})

		it('should order by a single field in descending order', async () => {
			const results = await provider
				.from<User>('users')
				.orderByDescending((u) => u.age)
				.toArray()

			expect(results).toEqual([
				{ id: 4, name: 'David', age: 35, email: 'david@example.com' },
				{ id: 2, name: 'Bob', age: 30, email: 'bob@example.com' },
				{ id: 1, name: 'Alice', age: 25, email: 'alice@example.com' },
				{ id: 3, name: 'Charlie', age: 20, email: 'charlie@example.com' },
			])
		})

		it('should order by a transformed field', async () => {
			const results = await provider
				.from<User>('users')
				.orderBy((u) => u.name.toUpperCase())
				.toArray()

			expect(results).toEqual([
				{ id: 1, name: 'Alice', age: 25, email: 'alice@example.com' },
				{ id: 2, name: 'Bob', age: 30, email: 'bob@example.com' },
				{ id: 3, name: 'Charlie', age: 20, email: 'charlie@example.com' },
				{ id: 4, name: 'David', age: 35, email: 'david@example.com' },
			])
		})

		it('should combine ordering with other operations', async () => {
			const results = await provider
				.from<User>('users')
				.where((u) => u.age > 20)
				.orderBy((u) => u.name)
				.select((u) => ({ name: u.name, age: u.age }))
				.toArray()

			expect(results).toEqual([
				{ name: 'Alice', age: 25 },
				{ name: 'Bob', age: 30 },
				{ name: 'David', age: 35 },
			])
		})
	})
})
