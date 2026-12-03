import knex, { type Knex } from 'knex'
import { KnexQueryProvider } from '../src/index'

export interface User {
	id: number
	name: string
	age: number
	department: string
}

export interface RecordedQuery {
	sql: string
	bindings: unknown[]
}

/** Exhaustive log of every statement actually sent to sqlite, in order. */
export const executedQueries: RecordedQuery[] = []

export function clearQueries(): void {
	executedQueries.length = 0
}

let db: Knex
export let provider: KnexQueryProvider
export function getDb(): Knex {
	return db
}

before(async () => {
	// Create an in-memory SQLite database for testing	const { default: knex } = await import('knex')
	db = knex({
		client: 'sqlite3',
		connection: {
			filename: ':memory:',
		},
		useNullAsDefault: true,
	})

	// Record every statement actually executed against sqlite, in order.
	// Knex emits `query` right before running each statement (DDL, inserts,
	// and every linq query). We keep the raw sql + bindings so tests can
	// assert the exhaustive list with `executedQueries`.
	db.on('query', (event: { sql: string; bindings: unknown[] }) => {
		executedQueries.push({ sql: event.sql, bindings: [...event.bindings] })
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
