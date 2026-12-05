import type { QuerySource } from './query'

/** A root that the provider can write to. Derived queries remain read-only. */
export interface WriteTarget<Entry extends object, Handle = unknown> extends QuerySource<Entry> {
	readonly owner: CUD<Handle>
	readonly handle: Handle
}

export type CudSource<Entry extends object, Handle = unknown> = WriteTarget<Entry, Handle>

/** Object fields are matched with AND. A predicate can express computed conditions. */
export type Match<Entry> = Partial<Entry> | ((entry: Entry) => boolean)
/** Object fields are written directly. A function computes a patch from each current row. */
export type Patch<Entry> = Partial<Entry> | ((current: Entry) => Partial<Entry>)

export type WriteCommand<Entry extends object> =
	| { readonly kind: 'insert'; readonly rows: readonly Entry[] }
	| {
			readonly kind: 'update'
			readonly match: Match<Entry>
			readonly patch: Patch<Entry>
			readonly expected?: 'one'
			readonly allowFullTable?: boolean
	  }
	| {
			readonly kind: 'delete'
			readonly match: Match<Entry>
			readonly expected?: 'one'
			readonly allowFullTable?: boolean
	  }
	| {
			readonly kind: 'upsert'
			readonly match: Match<Entry>
			readonly insert: Entry
			readonly patch: Patch<Entry>
	  }

/** Provider write executor. Engines build commands and expose their own public API. */
export interface CUD<Handle = unknown> {
	/** Shared by this executor and transactions bound to it. */
	readonly owner: CUD<Handle>
	execute<Entry extends object>(
		target: WriteTarget<Entry, Handle>,
		command: WriteCommand<NoInfer<Entry>>
	): Promise<number>
	executeReturning<Entry extends object>(
		target: WriteTarget<Entry, Handle>,
		command: WriteCommand<NoInfer<Entry>>
	): Promise<readonly Entry[]>
}

export interface Transaction<Handle = unknown> extends CUD<Handle> {
	commit(): Promise<void>
	rollback(): Promise<void>
}

export interface TransactionalCUD<Handle = unknown> extends CUD<Handle> {
	beginTransaction(): Promise<Transaction<Handle>>
}

/** Shared validation for engines and providers before a write is performed. */
export function assertWriteAllowed<Entry extends object>(command: WriteCommand<Entry>): void {
	if (command.kind !== 'update' && command.kind !== 'delete') return
	if (typeof command.match === 'function') return
	const supplied = Object.values(command.match).some((value) => value !== undefined)
	if (!supplied && !command.allowFullTable) {
		throw new Error(
			'Empty match selects the whole table: pass { allowFullTable: true } to confirm.'
		)
	}
}

/** Optional provider base for ownership and command validation. */
export abstract class ACud<Handle = unknown> implements CUD<Handle> {
	/**
	 * databases: get() => this
	 * transactions: constructor(readonly owner)
	 */
	abstract readonly owner: CUD<Handle>

	async execute<Entry extends object>(
		target: WriteTarget<Entry, Handle>,
		command: WriteCommand<NoInfer<Entry>>
	): Promise<number> {
		this.check(target, command)
		return this.doExecute(target, command, 'count')
	}

	async executeReturning<Entry extends object>(
		target: WriteTarget<Entry, Handle>,
		command: WriteCommand<NoInfer<Entry>>
	): Promise<readonly Entry[]> {
		this.check(target, command)
		return this.doExecute(target, command, 'rows')
	}

	private check<Entry extends object>(
		target: WriteTarget<Entry, Handle>,
		command: WriteCommand<Entry>
	): void {
		if (target.owner !== this.owner)
			throw new Error('Write target belongs to another CUD executor.')
		assertWriteAllowed(command)
	}

	protected abstract doExecute<Entry extends object>(
		target: WriteTarget<Entry, Handle>,
		command: WriteCommand<Entry>,
		result: 'count'
	): Promise<number>
	protected abstract doExecute<Entry extends object>(
		target: WriteTarget<Entry, Handle>,
		command: WriteCommand<Entry>,
		result: 'rows'
	): Promise<readonly Entry[]>
	protected abstract doExecute<Entry extends object>(
		target: WriteTarget<Entry, Handle>,
		command: WriteCommand<Entry>,
		result: 'count' | 'rows'
	): Promise<number | readonly Entry[]>
}
