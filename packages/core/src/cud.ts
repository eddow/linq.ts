import type { QuerySource } from './query'

/**
 * A root the provider can write to. Derived queries remain read-only — only the
 * root returned by `table()` / `MemCrudProvider.table()` carries the `handle`.
 */
export interface WriteTarget<Entry extends object, Handle = unknown> extends QuerySource<Entry> {
	readonly handle: Handle
}

/** Alias of {@link WriteTarget}: a writable root for `CUD.execute`. */
export type CudSource<Entry extends object, Handle = unknown> = WriteTarget<Entry, Handle>

/**
 * Row selector for `update`/`delete`/`upsert`.
 *
 * Object fields are AND-matched (`undefined` ignored, `null` matches only null,
 * otherwise `stableKey` equality). A predicate can express computed conditions.
 */
export type Match<Entry> = Partial<Entry> | ((entry: Entry) => boolean)
/**
 * Row changes for `update`/`upsert`/`mergeFrom`.
 *
 * Object fields are written directly (`undefined` fields never overwrite). A function
 * computes a patch from each current row (receives a clone).
 */
export type Patch<Entry> = Partial<Entry> | ((current: Entry) => Partial<Entry>)

export type WriteCommand<Target extends object, Source = any> =
	| { readonly kind: 'insert'; readonly rows: readonly Target[] }
	| {
			readonly kind: 'update'
			readonly match: Match<Target>
			readonly patch: Patch<Target>
			readonly expected?: 'one'
			readonly allowFullTable?: boolean
	  }
	| {
			readonly kind: 'delete'
			readonly match: Match<Target>
			readonly expected?: 'one'
			readonly allowFullTable?: boolean
	  }
	| {
			readonly kind: 'upsert'
			readonly match: Match<Target>
			readonly insert: Target
			readonly patch: Patch<Target>
	  }
	| {
			readonly kind: 'mergeFrom'
			readonly source: QuerySource<Source>
			readonly match: (target: Target, source: Source) => boolean
			readonly whenMatched: (target: Target, source: Source) => Partial<Target>
			readonly whenNotMatched?: (source: Source) => Target
	  }
	| {
			readonly kind: 'mergeFrom'
			readonly source: QuerySource<Source>
			readonly match: (target: Target, source: Source) => boolean
			readonly whenMatched?: (target: Target, source: Source) => Partial<Target>
			readonly whenNotMatched: (source: Source) => Target
	  }

/** The source-driven merge arm of {@link WriteCommand}. At least one action is required. */
export type MergeFromCommand<Target extends object, Source> = Extract<
	WriteCommand<Target, Source>,
	{ readonly kind: 'mergeFrom' }
>

/**
 * Provider write executor. Engines build commands and expose their own public API;
 * this is the shared `execute` / `executeReturning` contract.
 */
export interface CUD<Handle = unknown> {
	/** Shared by this executor and transactions bound to it. */
	readonly owner: CUD<Handle>
	/**
	 * Run a write command, returning the affected count.
	 *
	 * @param target - writable root (must share this executor's `owner`)
	 * @param command - one of `insert`/`update`/`delete`/`upsert`/`mergeFrom`
	 * @returns number of affected rows
	 * @throws when the target belongs to another executor, or on empty-match whole-table writes without `allowFullTable`
	 * @example
	 * ```ts
	 * await provider.execute(target, { kind: 'delete', match: { id: 1 } })
	 * ```
	 */
	execute<Target extends object, Source = any>(
		target: WriteTarget<Target, Handle>,
		command: WriteCommand<NoInfer<Target>, Source>
	): Promise<number>
	/**
	 * Run a write command, returning affected snapshots (clones, in source order for merges).
	 *
	 * @param target - writable root (must share this executor's `owner`)
	 * @param command - one of `insert`/`update`/`delete`/`upsert`/`mergeFrom`
	 * @returns readonly affected-row snapshots
	 * @throws when the target belongs to another executor, or on empty-match whole-table writes without `allowFullTable`
	 */
	executeReturning<Target extends object, Source = any>(
		target: WriteTarget<Target, Handle>,
		command: WriteCommand<NoInfer<Target>, Source>
	): Promise<readonly Target[]>
}

export interface Transaction<Handle = unknown> extends CUD<Handle> {
	/**
	 * Commit staged writes. Swaps staged copies into the live collection (memory)
	 * or commits the DB transaction.
	 *
	 * @throws when already committed or rolled back
	 */
	commit(): Promise<void>
	/**
	 * Discard staged writes without touching the live collection.
	 *
	 * @throws when already committed or rolled back
	 */
	rollback(): Promise<void>
}

export interface TransactionalCUD<Handle = unknown> extends CUD<Handle> {
	/**
	 * Start a staged transaction: `query()` reads the staged view, `execute()`
	 * stages writes, `commit()` applies them, `rollback()` discards them.
	 *
	 * @returns a new transaction bound to this executor's owner
	 */
	beginTransaction(): Promise<Transaction<Handle>>
}

/**
 * Shared validation for engines and providers before a write is performed.
 * Rejects whole-table `update`/`delete` (empty object match) without explicit opt-in.
 *
 * @param command - write command to validate (only `update`/`delete` checked)
 * @throws when an object match supplies no defined field and `allowFullTable` is not set
 * @example
 * ```ts
 * assertWriteAllowed({ kind: 'delete', match: {} }) // throws
 * ```
 */
export function assertWriteAllowed<Target extends object, Source>(
	command: WriteCommand<Target, Source>
): void {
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
	 * Owner token shared by this executor, its roots, and its transactions.
	 * Databases return `this`; transactions capture the parent's owner.
	 */
	abstract readonly owner: CUD<Handle>

	async execute<Target extends object, Source = any>(
		target: WriteTarget<Target, Handle>,
		command: WriteCommand<NoInfer<Target>, Source>
	): Promise<number> {
		this.check(target, command)
		return this.doExecute(target, command, 'count')
	}

	async executeReturning<Target extends object, Source = any>(
		target: WriteTarget<Target, Handle>,
		command: WriteCommand<NoInfer<Target>, Source>
	): Promise<readonly Target[]> {
		this.check(target, command)
		return this.doExecute(target, command, 'rows')
	}

	private check<Target extends object, Source>(
		target: WriteTarget<Target, Handle>,
		command: WriteCommand<Target, Source>
	): void {
		if (target.owner !== this.owner)
			throw new Error('Write target belongs to another CUD executor.')
		assertWriteAllowed(command)
	}

	protected abstract doExecute<Target extends object, Source = any>(
		target: WriteTarget<Target, Handle>,
		command: WriteCommand<Target, Source>,
		result: 'count'
	): Promise<number>
	protected abstract doExecute<Target extends object, Source = any>(
		target: WriteTarget<Target, Handle>,
		command: WriteCommand<Target, Source>,
		result: 'rows'
	): Promise<readonly Target[]>
	protected abstract doExecute<Target extends object, Source = any>(
		target: WriteTarget<Target, Handle>,
		command: WriteCommand<Target, Source>,
		result: 'count' | 'rows'
	): Promise<number | readonly Target[]>
}
