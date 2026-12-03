import { expect } from 'chai'
import { from } from '../src'

const users = [
	{ id: 1, name: 'Alice', age: 25, dept: 'HR' },
	{ id: 2, name: 'Bob', age: 30, dept: 'IT' },
]

describe('quantifiers', () => {
	it('any/all incl. vacuity', async () => {
		expect(await from(users).any()).to.equal(true)
		expect(await from([] as typeof users).any()).to.equal(false)
		expect(await from(users).any((u) => u.age > 28)).to.equal(true)
		expect(await from(users).any((u) => u.age > 100)).to.equal(false)
		expect(await from(users).all((u) => u.age >= 20)).to.equal(true)
		expect(await from(users).all((u) => u.age > 26)).to.equal(false)
		expect(await from([] as typeof users).all(() => false)).to.equal(true)
		expect(
			await from(users)
				.where((u) => u.age > 100)
				.any()
		).to.equal(false)
	})
	it('contains / sequenceEqual', async () => {
		expect(
			await from(users)
				.select((u) => u.dept)
				.contains('HR')
		).to.equal(true)
		expect(
			await from(users)
				.select((u) => u.dept)
				.contains('XX')
		).to.equal(false)
		expect(await from([1, 2, 3]).sequenceEqual([1, 2, 3])).to.equal(true)
		expect(await from([1, 2, 3]).sequenceEqual([3, 2, 1])).to.equal(false)
		expect(await from([1, 2]).sequenceEqual([1, 2, 3])).to.equal(false)
	})
	it('early-exits any() after the first match', async () => {
		let calls = 0
		const r = await from([1, 2, 3, 4]).any((x) => {
			calls++
			return x === 2
		})
		expect(r).to.equal(true)
		expect(calls).to.equal(2)
	})
})
