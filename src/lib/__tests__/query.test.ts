import { describe, expect, test } from '@jest/globals'
import { Query } from '../query'

describe('Query', () => {
	test('should create a query with a table name', () => {
		const query = new Query('users')
		expect(query.table).toBe('users')
	})

	test('should add a where clause', () => {
		const query = new Query('users')
		query.where('age', '>', 18)
		expect(query.whereClauses).toHaveLength(1)
		expect(query.whereClauses[0]).toEqual({
			column: 'age',
			operator: '>',
			value: 18,
		})
	})

	test('should add multiple where clauses', () => {
		const query = new Query('users')
		query.where('age', '>', 18).where('name', '=', 'John')
		expect(query.whereClauses).toHaveLength(2)
		expect(query.whereClauses[1]).toEqual({
			column: 'name',
			operator: '=',
			value: 'John',
		})
	})

	test('should add an order by clause', () => {
		const query = new Query('users')
		query.orderBy('age', 'desc')
		expect(query.orderByClause).toEqual({
			column: 'age',
			direction: 'desc',
		})
	})

	test('should add a limit clause', () => {
		const query = new Query('users')
		query.limit(10)
		expect(query.limitClause).toBe(10)
	})

	test('should add an offset clause', () => {
		const query = new Query('users')
		query.offset(5)
		expect(query.offsetClause).toBe(5)
	})

	test('should add select columns', () => {
		const query = new Query('users')
		query.select('id', 'name', 'age')
		expect(query.selectColumns).toEqual(['id', 'name', 'age'])
	})

	test('should add a join clause', () => {
		const query = new Query('users')
		query.join('posts', 'users.id', '=', 'posts.user_id')
		expect(query.joinClauses).toHaveLength(1)
		expect(query.joinClauses[0]).toEqual({
			table: 'posts',
			column1: 'users.id',
			operator: '=',
			column2: 'posts.user_id',
		})
	})

	test('should add a group by clause', () => {
		const query = new Query('users')
		query.groupBy('age')
		expect(query.groupByColumns).toEqual(['age'])
	})

	test('should add a having clause', () => {
		const query = new Query('users')
		query.having('count', '>', 5)
		expect(query.havingClause).toEqual({
			column: 'count',
			operator: '>',
			value: 5,
		})
	})
})
