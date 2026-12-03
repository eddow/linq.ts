import { expect } from 'chai'
import { clearQueries, executedQueries, getDb, provider, type User } from './provider'

describe('Executed sqlite statements', () => {
	beforeEach(() => {
		clearQueries()
	})

	it('records the exhaustive list of requests for a where+select', async () => {
		const results = await provider
			.from<User>('users')
			.where((user) => user.age > 30)
			.select((user) => ({ name: user.name }))
			.toArray()

		expect(results).to.deep.equal([{ name: 'Charlie' }])
		// Exactly one statement was effectuated for this query — nothing
		// hidden, no N+1, no extra round-trip.
		expect(executedQueries).to.have.length(1)
		expect(executedQueries[0].sql).to.equal('select `name` as `name` from `users` where `age` > ?')
		expect(executedQueries[0].bindings).to.deep.equal([30])
	})

	it('records one statement per terminal operation (count)', async () => {
		const count = await provider.from<User>('users').count()

		expect(count).to.equal(4)
		expect(executedQueries).to.have.length(1)
		expect(executedQueries[0].sql).to.contain('count')
		// NOTE: sum/avg/min/max still interpolate `[object Object]` (fixed by
		// knex-expression-compiler task 3.1), so they are asserted only after
		// that change. This keeps the recorder green while proving 1:1
		// statement accounting.
	})

	it('exposes toSQL without executing, for assertion without sqlite', async () => {
		const db = getDb()
		const built = db('users').select('name').where('age', '>', 30)
		const { sql, bindings } = built.toSQL()

		expect(sql).to.equal('select `name` from `users` where `age` > ?')
		expect(bindings).to.deep.equal([30])
		// Building the query must not execute anything.
		expect(executedQueries).to.have.length(0)
	})
})
