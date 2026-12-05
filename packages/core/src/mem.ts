import { DirectQuerySource, MemQuerySource, empty, range, repeat } from './mem-linq'
import { stableKey } from './query'
import type { QueryProvider } from './query'
import type {
	CUD,
	Match,
	Patch,
	Transaction,
	TransactionalCUD,
	WriteCommand,
	WriteTarget,
} from './cud'
import { ACud } from './cud'
import type { IterableRoot, QuerySource } from './query'

/** Clone a row so stored, staged, and returned snapshots never alias each other. */
function cloneRow<Entry extends object>(row: Entry): Entry {
	const sc = (globalThis as { structuredClone?: <T>(value: T) => T }).structuredClone
	if (typeof sc === 'function') return sc(row)
	return JSON.parse(JSON.stringify(row)) as Entry
}

/** Partial-object match: `undefined` ignored, `null` matches only null, else stableKey equality. */
function matchesPartial<Entry extends object>(row: Entry, example: Partial<Entry>): boolean {
	for (const [key, wanted] of Object.entries(example)) {
		if (wanted === undefined) continue
		const actual = (row as Record<string, unknown>)[key]
		if (wanted === null) {
			if (actual !== null) return false
			continue
		}
		if (stableKey(actual) !== stableKey(wanted)) return false
	}
	return true
}

function toArrayPredicate<Entry extends object>(match: Match<Entry>): (row: Entry) => boolean {
	if (typeof match === 'function') return (row: Entry) => match(cloneRow(row))
	return (row: Entry) => matchesPartial(row, match)
}

/** Drop `undefined` patch fields so they never overwrite existing values. */
function definedPatch<Entry extends object>(patch: Partial<Entry>): Partial<Entry> {
	const out: Record<string, unknown> = {}
	for (const [key, value] of Object.entries(patch)) {
		if (value !== undefined) out[key] = value
	}
	return out as Partial<Entry>
}

function assertSingle(expected: 'one' | undefined, count: number, op: string): void {
	if (expected !== 'one') return
	if (count === 0) throw new Error(`Expected exactly one row for ${op}, but no rows matched.`)
	if (count > 1) throw new Error(`Expected exactly one row for ${op}, but ${count} rows matched.`)
}

function resolvePatch<Entry extends object>(patch: Patch<Entry>, row: Entry): Partial<Entry> {
	if (typeof patch === 'function') return definedPatch(patch(cloneRow(row)))
	return definedPatch(patch)
}

/**
 * In-place command runner over `rows` (live collection or staged copy).
 * Matches and function patches are computed before any mutation, so callback
 * errors and `expected: 'one'` rejections leave the collection untouched.
 * Always returns the affected snapshots; callers derive the count via `.length`.
 */
function runArrayDirect<Entry extends object>(
	rows: Entry[],
	command: WriteCommand<Entry>
): readonly Entry[] {
	switch (command.kind) {
		case 'insert': {
			const stored = command.rows.map(cloneRow)
			rows.push(...stored)
			return stored.map(cloneRow)
		}
		case 'update': {
			const predicate = toArrayPredicate(command.match)
			const indices: number[] = []
			rows.forEach((row, index) => {
				if (predicate(row)) indices.push(index)
			})
			assertSingle(command.expected, indices.length, 'update')
			const patches = indices.map((index) => resolvePatch(command.patch, rows[index]))
			indices.forEach((rowIndex, k) => {
				Object.assign(rows[rowIndex], patches[k])
			})
			return indices.map((index) => cloneRow(rows[index]))
		}
		case 'delete': {
			const predicate = toArrayPredicate(command.match)
			const indices: number[] = []
			rows.forEach((row, index) => {
				if (predicate(row)) indices.push(index)
			})
			assertSingle(command.expected, indices.length, 'delete')
			const removed = indices.map((index) => cloneRow(rows[index]))
			for (let k = indices.length - 1; k >= 0; k--) rows.splice(indices[k], 1)
			return removed
		}
		case 'upsert': {
			const predicate = toArrayPredicate(command.match)
			const indices: number[] = []
			rows.forEach((row, index) => {
				if (predicate(row)) indices.push(index)
			})
			if (indices.length > 0) {
				const patches = indices.map((index) => resolvePatch(command.patch, rows[index]))
				indices.forEach((rowIndex, k) => {
					Object.assign(rows[rowIndex], patches[k])
				})
				return indices.map((index) => cloneRow(rows[index]))
			}
			const stored = cloneRow(command.insert)
			rows.push(stored)
			return [cloneRow(stored)]
		}
	}
}

/** Set-native command runner: mutates the live `Set` directly, no array round-trip. */
function runSetDirect<Entry extends object>(
	rows: Set<Entry>,
	command: WriteCommand<Entry>
): readonly Entry[] {
	const scan = (match: Match<Entry>): Entry[] => {
		const predicate = toArrayPredicate(match)
		const matched: Entry[] = []
		for (const row of rows) {
			if (predicate(row)) matched.push(row)
		}
		return matched
	}
	switch (command.kind) {
		case 'insert': {
			const stored = command.rows.map(cloneRow)
			for (const row of stored) rows.add(row)
			return stored.map(cloneRow)
		}
		case 'update': {
			const matched = scan(command.match)
			assertSingle(command.expected, matched.length, 'update')
			const patches = matched.map((row) => resolvePatch(command.patch, row))
			matched.forEach((row, k) => {
				Object.assign(row, patches[k])
			})
			return matched.map(cloneRow)
		}
		case 'delete': {
			const matched = scan(command.match)
			assertSingle(command.expected, matched.length, 'delete')
			const removed = matched.map(cloneRow)
			for (const row of matched) rows.delete(row)
			return removed
		}
		case 'upsert': {
			const matched = scan(command.match)
			if (matched.length > 0) {
				const patches = matched.map((row) => resolvePatch(command.patch, row))
				matched.forEach((row, k) => {
					Object.assign(row, patches[k])
				})
				return matched.map(cloneRow)
			}
			const stored = cloneRow(command.insert)
			rows.add(stored)
			return [cloneRow(stored)]
		}
	}
}

/** Backing collection for a writable memory root: a live array or `Set`. */
export type MemHandle<Entry extends object = object> = Entry[] | Set<Entry>

/** Dispatch to the array or Set runner based on the backing collection. */
function runDirect<Entry extends object>(
	target: MemHandle<Entry>,
	command: WriteCommand<Entry>
): readonly Entry[] {
	if (target instanceof Set) return runSetDirect(target, command)
	return runArrayDirect(target, command)
}

/** Writable memory root with query behavior inherited directly. */
export class MemCrudSource<Entry extends object> extends MemQuerySource<Entry> implements WriteTarget<Entry, MemHandle> {
	readonly handle: MemHandle<Entry>
	constructor(readonly owner: CUD<MemHandle>, rows: MemHandle<Entry>) {
		super(new DirectQuerySource(rows))
		this.handle = rows
	}
	get rows(): MemHandle<Entry> { return this.handle }
}

/** In-memory write executor. `owner` is itself; `table(rows)` wraps a live array. */
export class MemCrudProvider extends ACud<MemHandle> implements QueryProvider, TransactionalCUD<MemHandle> {
	private static readonly shared = new MemCrudProvider()
	static instance(): MemCrudProvider { return MemCrudProvider.shared }
	from<Entry>(source: IterableRoot<Entry>): QuerySource<Entry> { return MemQuerySource.from(source) }
	range(start: number, count: number): QuerySource<number> { return range(start, count) }
	repeat<Entry>(value: Entry, count: number): QuerySource<Entry> { return repeat(value, count) }
	empty<Entry>(): QuerySource<Entry> { return empty<Entry>() }
	get owner(): CUD<MemHandle> {
		return this
	}
	table<Entry extends object>(rows: MemHandle<Entry>): MemCrudSource<Entry> {
		return new MemCrudSource<Entry>(this, rows)
	}
	beginTransaction(): Promise<MemTransaction> {
		return Promise.resolve(new MemTransaction(this))
	}
	protected doExecute<Entry extends object>(
		target: WriteTarget<Entry, MemHandle>,
		command: WriteCommand<Entry>,
		result: 'count'
	): Promise<number>
	protected doExecute<Entry extends object>(
		target: WriteTarget<Entry, MemHandle>,
		command: WriteCommand<Entry>,
		result: 'rows'
	): Promise<readonly Entry[]>
	protected doExecute<Entry extends object>(
		target: WriteTarget<Entry, MemHandle>,
		command: WriteCommand<Entry>,
		result: 'count' | 'rows'
	): Promise<number | readonly Entry[]> {
		const rows = runDirect(target.handle as Entry[] | Set<Entry>, command)
		return Promise.resolve(result === 'count' ? rows.length : rows)
	}
}

/** Staged in-memory transaction sharing the parent owner; commit swaps copies in place. */
export class MemTransaction extends ACud<MemHandle> implements Transaction<MemHandle> {
	private readonly staged = new Map<MemHandle, MemHandle>()
	private settled = false
	constructor(private readonly parent: MemCrudProvider) {
		super()
	}
	get owner(): CUD<MemHandle> {
		return this.parent.owner
	}
	/** Query the transaction's staged view of a writable root. */
	query<Entry extends object>(target: WriteTarget<Entry, MemHandle>): QuerySource<Entry> {
		if (this.settled) throw new Error('Transaction has already been committed or rolled back.')
		if (target.owner !== this.owner)
			throw new Error('Write target belongs to another CUD executor.')
		return MemQuerySource.from(this.stagingFor(target) as IterableRoot<Entry>)
	}
	private stagingFor<Entry extends object>(target: WriteTarget<Entry, MemHandle>): Entry[] | Set<Entry> {
		const live = target.handle
		let copy = this.staged.get(live) as Entry[] | Set<Entry> | undefined
		if (!copy) {
			copy = Array.isArray(live)
				? (Array.from(live, cloneRow) as Entry[])
				: (new Set(Array.from(live, cloneRow)) as Set<Entry>)
			this.staged.set(live, copy as MemHandle)
		}
		return copy
	}
	protected doExecute<Entry extends object>(
		t: WriteTarget<Entry, MemHandle>,
		c: WriteCommand<Entry>,
		r: 'count'
	): Promise<number>
	protected doExecute<Entry extends object>(
		t: WriteTarget<Entry, MemHandle>,
		c: WriteCommand<Entry>,
		r: 'rows'
	): Promise<readonly Entry[]>
	protected doExecute<Entry extends object>(
		t: WriteTarget<Entry, MemHandle>,
		c: WriteCommand<Entry>,
		r: 'count' | 'rows'
	): Promise<number | readonly Entry[]> {
		if (this.settled)
			return Promise.reject(new Error('Transaction has already been committed or rolled back.'))
		const rows = runDirect(this.stagingFor(t), c)
		return Promise.resolve(r === 'count' ? rows.length : rows)
	}
	async commit(): Promise<void> {
		if (this.settled) throw new Error('Transaction has already been committed or rolled back.')
		for (const [live, copy] of this.staged) {
			if (Array.isArray(live)) {
				live.length = 0
				live.push(...copy)
			} else {
				live.clear()
				for (const row of copy) live.add(row)
			}
		}
		this.staged.clear()
		this.settled = true
	}
	async rollback(): Promise<void> {
		if (this.settled) throw new Error('Transaction has already been committed or rolled back.')
		this.staged.clear()
		this.settled = true
	}
}
