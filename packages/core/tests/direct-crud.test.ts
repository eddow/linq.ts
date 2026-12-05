import { expect } from 'chai'
import type { CUD, WriteTarget } from '../src'
import { from, MemCrudProvider } from '../src'
import { directCrud } from '../src/direct'

describe('directCrud', () => {
	it('keeps direct methods bound to their executor', async () => {
		const target = { handle: 'items' } as WriteTarget<{ id: number }, string>
		const calls: string[] = []
		const executor = (
			name: string
		): CUD<string> & { from(): WriteTarget<{ id: number }, string> } => ({
			get owner() {
				return this
			},
			from() {
				return target
			},
			async execute(received) {
				expect(received).to.equal(target)
				calls.push(name)
				return calls.length
			},
			async executeReturning() {
				throw new Error('unexpected returning request')
			},
		})
		const first = executor('first')
		const second = executor('second')
		const firstProvider = directCrud(first)
		expect(directCrud(first)).to.equal(firstProvider)
		expect(firstProvider.owner).to.equal(firstProvider)
		expect('update' in first.from()).to.equal(false)
		const firstTable = firstProvider.from()
		const secondTable = directCrud(second).from()
		expect(await firstTable.update({ id: 1 }, { id: 2 })).to.equal(1)
		expect(await secondTable.update({ id: 1 }, { id: 3 })).to.equal(2)
		expect(calls).to.deep.equal(['first', 'second'])
	})

	it('submits the original string-handled target and command to a CUD executor', async () => {
		const executor: CUD<string> & { from(name: string): WriteTarget<{ id: number }, string> } = {
			get owner() {
				return this
			},
			from(name) {
				expect(name).to.equal('children')
				return target
			},
			async execute(received, command) {
				expect(received).to.equal(target)
				expect(command).to.deep.equal({ kind: 'update', match: { id: 1 }, patch: { id: 2 } })
				return 7
			},
			async executeReturning() {
				throw new Error('unexpected returning request')
			},
		}
		const target = { handle: 'children' } as WriteTarget<{ id: number }, string>
		expect(await directCrud(executor).from('children').update({ id: 1 }, { id: 2 })).to.equal(7)
	})

	for (const kind of ['array', 'set']) {
		it(`updates a live ${kind} through a composed engine + provider`, async () => {
			const rows = [
				{ age: 11, gifts: 1 },
				{ age: 9, gifts: 0 },
			]
			const plain = MemCrudProvider.instance
			const provider = directCrud(plain)
			const table = provider.from(kind === 'array' ? rows : new Set(rows))
			const view = table.where((child) => child.age > 10)

			// The composed view is its own executor identity: roots it creates
			// are owned by the view (foreign to the plain provider's roots,
			// so cross-executor writes still reject — same store, distinct owner).
			expect(table.owner).to.equal(provider)
			expect(
				await table.update(
					(child) => child.age > 10,
					(child) => ({ gifts: child.gifts + 1 })
				)
			).to.equal(1)
			expect(rows.map((child) => child.gifts)).to.deep.equal([2, 0])
			expect((await view.first()).gifts).to.equal(2)
			expect('update' in view).to.equal(false)
			expect('update' in plain.from(rows)).to.equal(false)
			expect('update' in provider.from(rows)).to.equal(true)

			expect(await table.update({}, { gifts: 3 }, { allowFullTable: true })).to.equal(2)
		})
	}

	it('adds all write methods via userland composition', async () => {
		const plain = MemCrudProvider.instance
		const provider = directCrud(plain)
		expect(directCrud(plain)).to.equal(provider)
		expect(provider.owner).to.equal(provider)
		const rows = [{ id: 1, gifts: 0 }]
		const table = provider.from(rows)
		expect(table.owner).to.equal(provider)
		expect(table.handle).to.equal(rows)
		expect(await table.insert([{ id: 2, gifts: 0 }])).to.equal(1)
		expect(await table.insertReturning([{ id: 3, gifts: 0 }])).to.deep.equal([{ id: 3, gifts: 0 }])
		expect(await table.update({ id: 1 }, { gifts: 1 })).to.equal(1)
		expect(await table.updateReturning({ id: 2 }, { gifts: 2 })).to.deep.equal([
			{ id: 2, gifts: 2 },
		])
		expect(await table.upsert({ id: 3 }, { id: 3, gifts: 9 }, { gifts: 3 })).to.equal(1)
		expect(await table.upsertReturning({ id: 4 }, { id: 4, gifts: 4 }, { gifts: 9 })).to.deep.equal(
			[{ id: 4, gifts: 4 }]
		)
		const source = provider.from([
			{ id: 1, gifts: 5 },
			{ id: 5, gifts: 5 },
		])
		expect(
			await table.mergeFrom(source, (target, incoming) => target.id === incoming.id, {
				whenMatched: (_target, incoming) => ({ gifts: incoming.gifts }),
				whenNotMatched: (incoming) => incoming,
			})
		).to.equal(2)
		expect(
			await table.mergeFromReturning(
				provider.from([{ id: 2, gifts: 8 }]),
				(target, incoming) => target.id === incoming.id,
				{ whenMatched: (_target, incoming) => ({ gifts: incoming.gifts }) }
			)
		).to.deep.equal([{ id: 2, gifts: 8 }])
		expect(await table.delete({ id: 3 })).to.equal(1)
		expect(await table.deleteReturning({ id: 4 })).to.deep.equal([{ id: 4, gifts: 4 }])
		expect(rows).to.deep.equal([
			{ id: 1, gifts: 5 },
			{ id: 2, gifts: 8 },
			{ id: 5, gifts: 5 },
		])
	})

	it('plain roots stay engine-free; free from shares the provider owner', async () => {
		const rows = [{ id: 1 }]
		const target = from(rows)
		expect(target.owner).to.equal(MemCrudProvider.instance)
		expect('update' in target).to.equal(false)
		expect('handle' in from([1, 2])).to.equal(false)
		expect(
			'handle' in
				from(
					(function* () {
						yield { id: 1 }
					})()
				)
		).to.equal(false)
	})
})
