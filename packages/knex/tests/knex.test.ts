import type { Knex } from 'knex'
import { KnexQueryProvider } from '../src/index'

interface User {
	id: number
	name: string
	age: number
	department: string
}

describe('KnexQueryProvider', () => {
	let db: Knex
	let provider: KnexQueryProvider

	beforeAll(async () => {
		// Create an in-memory SQLite database for testing
		const { default: knex } = await import('knex')
		db = knex({
			client: 'sqlite3',
			connection: {
				filename: ':memory:',
			},
			useNullAsDefault: true,
		})

		// Create a test table
		await db.schema.createTable('users', (table: Knex.TableBuilder) => {
			table.increments('id')
			table.string('name')
			table.integer('age')
			table.string('department')
		})

		// Insert some test data
		await db('users').insert([
			{ name: 'Alice', age: 25, department: 'HR' },
			{ name: 'Bob', age: 30, department: 'IT' },
			{ name: 'Charlie', age: 35, department: 'HR' },
			{ name: 'David', age: 28, department: 'IT' },
		])

		provider = new KnexQueryProvider(db)
	})

	afterAll(async () => {
		await db.destroy()
	})

	describe('Basic filtering and projection', () => {
		it('should filter users by age', async () => {
			const results = await provider
				.from<User>('users')
				.where((u) => u.age > 25)
				.toArray()

			expect(results).toEqual([
				{ id: 2, name: 'Bob', age: 30, department: 'IT' },
				{ id: 3, name: 'Charlie', age: 35, department: 'HR' },
				{ id: 4, name: 'David', age: 28, department: 'IT' },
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
				{ a: 'Charlie', b: 35 },
				{ a: 'David', b: 28 },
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
				id: 3,
				name: 'Charlie',
				age: 35,
				department: 'HR',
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
				{ id: 1, name: 'Alice', age: 25, department: 'HR' },
				{ id: 4, name: 'David', age: 28, department: 'IT' },
				{ id: 2, name: 'Bob', age: 30, department: 'IT' },
				{ id: 3, name: 'Charlie', age: 35, department: 'HR' },
			])
		})

		it('should order by a single field in descending order', async () => {
			const results = await provider
				.from<User>('users')
				.orderByDescending((u) => u.age)
				.toArray()

			expect(results).toEqual([
				{ id: 3, name: 'Charlie', age: 35, department: 'HR' },
				{ id: 2, name: 'Bob', age: 30, department: 'IT' },
				{ id: 4, name: 'David', age: 28, department: 'IT' },
				{ id: 1, name: 'Alice', age: 25, department: 'HR' },
			])
		})

		it('should order by a transformed field', async () => {
			const results = await provider
				.from<User>('users')
				.orderBy((u) => u.name.toUpperCase())
				.toArray()

			expect(results).toEqual([
				{ id: 1, name: 'Alice', age: 25, department: 'HR' },
				{ id: 2, name: 'Bob', age: 30, department: 'IT' },
				{ id: 3, name: 'Charlie', age: 35, department: 'HR' },
				{ id: 4, name: 'David', age: 28, department: 'IT' },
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
				{ name: 'Charlie', age: 35 },
				{ name: 'David', age: 28 },
			])
		})
	})

	describe('Grouping', () => {
		it('should group users by department', async () => {
			const results = await provider
				.from<User>('users')
				.groupBy(
					(u) => u.department,
					(key, items) => ({
						department: key,
						count: items.length,
						averageAge: items.reduce((sum, item) => sum + item.age, 0) / items.length,
					})
				)
				.toArray()

			expect(results).toEqual([
				{ department: 'HR', count: 2, averageAge: 30 },
				{ department: 'IT', count: 2, averageAge: 29 },
			])
		})
	})
})
