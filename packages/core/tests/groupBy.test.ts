import { expect } from 'chai'
import { from } from '../src'

interface User {
	id: number
	name: string
	age: number
	department: string
	salary: number
}

describe('GroupBy', () => {
	const users: User[] = [
		{ id: 1, name: 'Alice', age: 25, department: 'HR', salary: 50000 },
		{ id: 2, name: 'Bob', age: 30, department: 'IT', salary: 60000 },
		{ id: 3, name: 'Charlie', age: 35, department: 'HR', salary: 55000 },
		{ id: 4, name: 'David', age: 28, department: 'IT', salary: 65000 },
		{ id: 5, name: 'Eve', age: 32, department: 'Finance', salary: 70000 },
	]

	describe('Basic grouping', () => {
		it('should group by department', async () => {
			const results = await from(users)
				.groupBy(
					(u) => u.department,
					(key, items) => ({
						department: key,
						count: items.count(),
						averageAge: items.avg((item) => item.age),
					})
				)
				.toArray()

			expect(results).to.deep.equal([
				{ department: 'HR', count: 2, averageAge: 30 },
				{ department: 'IT', count: 2, averageAge: 29 },
				{ department: 'Finance', count: 1, averageAge: 32 },
			])
		})

		it('should group by age range', async () => {
			const results = await from(users)
				.groupBy(
					(u) => Math.floor(u.age / 10) * 10,
					(key, items) => ({
						ageRange: `${key}-${key + 9}`,
						count: items.count(),
						totalSalary: items.sum((item) => item.salary),
					})
				)
				.toArray()

			expect(results).to.deep.equal([
				{ ageRange: '20-29', count: 2, totalSalary: 115000 },
				{ ageRange: '30-39', count: 3, totalSalary: 185000 },
			])
		})
	})

	describe('Complex grouping', () => {
		it('should group by multiple fields', async () => {
			const results = await from(users)
				.groupBy(
					(u) => ({ department: u.department, ageRange: Math.floor(u.age / 10) * 10 }),
					(key, items) => ({
						department: key.department,
						ageRange: `${key.ageRange}-${key.ageRange + 9}`,
						count: items.count(),
						averageSalary: items.avg((item) => item.salary),
					})
				)
				.toArray()

			expect(results).to.deep.equal([
				{ department: 'HR', ageRange: '20-29', count: 1, averageSalary: 50000 },
				{ department: 'IT', ageRange: '30-39', count: 1, averageSalary: 60000 },
				{ department: 'HR', ageRange: '30-39', count: 1, averageSalary: 55000 },
				{ department: 'IT', ageRange: '20-29', count: 1, averageSalary: 65000 },
				{ department: 'Finance', ageRange: '30-39', count: 1, averageSalary: 70000 },
			])
		})

		it('should handle empty groups', async () => {
			const results = await from(users)
				.groupBy(
					(u) => u.age > 100,
					(key, items) => ({
						isSenior: key,
						count: items.count(),
					})
				)
				.toArray()

			expect(results).to.deep.equal([{ isSenior: false, count: 5 }])
		})
	})
})
