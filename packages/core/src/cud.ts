import type { QuerySource } from './query'

/** A root that the provider can write to. Derived queries remain read-only. */
export interface WriteTarget<Entry extends object, Handle = unknown> extends QuerySource<Entry> {
	readonly handle: Handle
}

export type CudSource<Entry extends object, Handle = unknown> = WriteTarget<Entry, Handle>

/** Object fields are matched with AND. A predicate can express computed conditions. */
export type Match<Entry> = Partial<Entry> | ((entry: Entry) => boolean)
/** Object fields are written directly. A function computes a patch from each current row. */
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

/** Provider write executor. Engines build commands and expose their own public API. */
export interface CUD<Handle = unknown> {
	/** Shared by this executor and transactions bound to it. */
	readonly owner: CUD<Handle>
	execute<Target extends object, Source = any>(
		target: WriteTarget<Target, Handle>,
		command: WriteCommand<NoInfer<Target>, Source>
	): Promise<number>
	executeReturning<Target extends object, Source = any>(
		target: WriteTarget<Target, Handle>,
		command: WriteCommand<NoInfer<Target>, Source>
	): Promise<readonly Target[]>
}

export interface Transaction<Handle = unknown> extends CUD<Handle> {
	commit(): Promise<void>
	rollback(): Promise<void>
}

export interface TransactionalCUD<Handle = unknown> extends CUD<Handle> {
	beginTransaction(): Promise<Transaction<Handle>>
}

/** Shared validation for engines and providers before a write is performed. */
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
	 * databases: get() => this
	 * transactions: constructor(readonly owner)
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
