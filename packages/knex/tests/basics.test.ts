import { expect } from 'chai'
import { type User, provider } from './provider'

describe('Basic filtering and projection', () => {
	it('should filter users by age', async () => {
		const query = provider.from<User>('users').where((user) => user.age > 30)
		const results = await query.toArray()
		expect(results).to.have.length(1)
		expect(results[0].name).to.equal('Charlie')
	})

	it('should project user names', async () => {
		const query = provider.from<User>('users').select((user) => ({ name: user.name }))
		const results = await query.toArray()
		expect(results).to.have.length(4)
		expect(results.map((r) => r.name)).to.deep.equal(['Alice', 'Bob', 'Charlie', 'David'])
	})

	it('should combine filtering and projection', async () => {
		const query = provider
			.from<User>('users')
			.where((user) => user.department === 'HR')
			.select((user) => ({ name: user.name, age: user.age }))
		const results = await query.toArray()
		expect(results).to.have.length(2)
		expect(results.map((r) => r.name)).to.deep.equal(['Alice', 'Charlie'])
	})
})

describe('Ordering', () => {
	it('should order users by age ascending', async () => {
		const query = provider.from<User>('users').orderBy((user) => user.age)
		const results = await query.toArray()
		expect(results.map((r) => r.name)).to.deep.equal(['Alice', 'David', 'Bob', 'Charlie'])
	})

	it('should order users by age descending', async () => {
		const query = provider.from<User>('users').orderByDescending((user) => user.age)
		const results = await query.toArray()
		expect(results.map((r) => r.name)).to.deep.equal(['Charlie', 'Bob', 'David', 'Alice'])
	})
})

describe('String operations', () => {
	it('should test strings', async () => {
		const query = provider.from<User>('users').where((user) => user.name.startsWith('A'))
		const results = await query.toArray()
		expect(results).to.have.length(1)
		expect(results[0].name).to.equal('Alice')
	})
	it('should concatenate strings', async () => {
		const query = provider.from<User>('users').select((user) => ({ name: user.name.concat('!') }))
		const results = await query.toArray()
		expect(results).to.have.length(4)
		expect(results.map((r) => r.name)).to.deep.equal(['Alice!', 'Bob!', 'Charlie!', 'David!'])
	})
	it('should template strings', async () => {
		const query = provider.from<User>('users').select((user) => ({ name: `${user.name}!` }))
		const results = await query.toArray()
		expect(results).to.have.length(4)
		expect(results.map((r) => r.name)).to.deep.equal(['Alice!', 'Bob!', 'Charlie!', 'David!'])
	})
	it('should add strings', async () => {
		// biome-ignore lint/style/useTemplate: We need to test the `+` operator
		const query = provider.from<User>('users').select((user) => ({ name: user.name + '!' }))
		const results = await query.toArray()
		expect(results).to.have.length(4)
		expect(results.map((r) => r.name)).to.deep.equal(['Alice!', 'Bob!', 'Charlie!', 'David!'])
	})
})
