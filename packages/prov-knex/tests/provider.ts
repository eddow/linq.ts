import knex, { type Knex } from 'knex'
import { KnexQueryProvider } from '../src/index'

export interface User {
	id: number
	name: string
	age: number
	department: string
}

let db: Knex
export let provider: KnexQueryProvider

before(async () => {
	// Create an in-memory SQLite database for testing	const { default: knex } = await import('knex')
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

after(async () => {
	await db.destroy()
})
