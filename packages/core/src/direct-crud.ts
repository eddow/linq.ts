import type { CUD, Match, Patch, WriteCommand, WriteTarget } from './cud'
import type { QuerySource } from './query'
import { cached1, overProto } from './utils'

type UpdateOptions = Pick<
	Extract<WriteCommand<object>, { kind: 'update' }>,
	'expected' | 'allowFullTable'
>
type DeleteOptions = Pick<
	Extract<WriteCommand<object>, { kind: 'delete' }>,
	'expected' | 'allowFullTable'
>
type MergeActions<Entry extends object, Source> =
	| {
			whenMatched: (target: Entry, source: Source) => Partial<Entry>
			whenNotMatched?: (source: Source) => Entry
	  }
	| {
			whenMatched?: (target: Entry, source: Source) => Partial<Entry>
			whenNotMatched: (source: Source) => Entry
	  }

/** Count and returning variants of each write command, bound to a writable root. */
export interface DirectWrites<Entry extends object> {
	insert(rows: readonly Entry[]): Promise<number>
	insertReturning(rows: readonly Entry[]): Promise<readonly Entry[]>
	update(match: Match<Entry>, patch: Patch<Entry>, options?: UpdateOptions): Promise<number>
	updateReturning(
		match: Match<Entry>,
		patch: Patch<Entry>,
		options?: UpdateOptions
	): Promise<readonly Entry[]>
	delete(match: Match<Entry>, options?: DeleteOptions): Promise<number>
	deleteReturning(match: Match<Entry>, options?: DeleteOptions): Promise<readonly Entry[]>
	upsert(match: Match<Entry>, insert: Entry, patch: Patch<Entry>): Promise<number>
	upsertReturning(
		match: Match<Entry>,
		insert: Entry,
		patch: Patch<Entry>
	): Promise<readonly Entry[]>
	mergeFrom<Source>(
		source: QuerySource<Source>,
		match: (target: Entry, source: Source) => boolean,
		actions: MergeActions<Entry, Source>
	): Promise<number>
	mergeFromReturning<Source>(
		source: QuerySource<Source>,
		match: (target: Entry, source: Source) => boolean,
		actions: MergeActions<Entry, Source>
	): Promise<readonly Entry[]>
}

const directPrototype = cached1(
	<Handle>(executor: CUD<Handle>): DirectWrites<object> => ({
		insert(this: WriteTarget<object, Handle>, rows) {
			return executor.execute(this, { kind: 'insert', rows })
		},
		insertReturning(this: WriteTarget<object, Handle>, rows) {
			return executor.executeReturning(this, { kind: 'insert', rows })
		},
		update(this: WriteTarget<object, Handle>, match, patch, options) {
			return executor.execute(this, { ...options, kind: 'update', match, patch })
		},
		updateReturning(this: WriteTarget<object, Handle>, match, patch, options) {
			return executor.executeReturning(this, { ...options, kind: 'update', match, patch })
		},
		delete(this: WriteTarget<object, Handle>, match, options) {
			return executor.execute(this, { ...options, kind: 'delete', match })
		},
		deleteReturning(this: WriteTarget<object, Handle>, match, options) {
			return executor.executeReturning(this, { ...options, kind: 'delete', match })
		},
		upsert(this: WriteTarget<object, Handle>, match, insert, patch) {
			return executor.execute(this, { kind: 'upsert', match, insert, patch })
		},
		upsertReturning(this: WriteTarget<object, Handle>, match, insert, patch) {
			return executor.executeReturning(this, { kind: 'upsert', match, insert, patch })
		},
		mergeFrom<Source>(
			this: WriteTarget<object, Handle>,
			source: QuerySource<Source>,
			match: (target: object, source: Source) => boolean,
			actions: MergeActions<object, Source>
		) {
			return executor.execute(this, { kind: 'mergeFrom', source, match, ...actions })
		},
		mergeFromReturning<Source>(
			this: WriteTarget<object, Handle>,
			source: QuerySource<Source>,
			match: (target: object, source: Source) => boolean,
			actions: MergeActions<object, Source>
		) {
			return executor.executeReturning(this, { kind: 'mergeFrom', source, match, ...actions })
		},
	})
)

type DirectFrom<Source> =
	Source extends WriteTarget<infer Entry, any> ? Source & DirectWrites<Entry> : Source
/**
 * Provider view whose writable `from()` roots also expose {@link DirectWrites}.
 *
 * NOTE: `Omit` copies only the public surface — protected members (e.g.
 * `ACud.doExecute`) are dropped. Userland composition that must stay
 * assignable to a concrete provider class MUST declare an explicit
 * `interface DirectX extends X { from(...) }` at the composition site —
 * neither the provider nor the engine ships such a coupling.
 */
export type DirectProvider<Provider extends { from: (...args: any[]) => QuerySource<any> }> = Omit<
	Provider,
	'from'
> & {
	/**
	 * Object collections: the engine wraps writable roots, so direct
	 * methods are statically available. (`Entry[] | Set<Entry>` is the
	 * documented object-collection convention — not a provider import.)
	 */
	from<Entry extends object>(
		source: Entry[] | Set<Entry>
	): WriteTarget<Entry, any> & DirectWrites<Entry>
	/** Everything else: the provider's own root type (read-only, unwrapped). */
	from(...args: Parameters<Provider['from']>): DirectFrom<ReturnType<Provider['from']>>
}

/**
 * Compose engine + provider in userland: wrap any provider's writable `from()`
 * roots with {@link DirectWrites}. Neither side imports the other — both only
 * share the `cud.ts`/`query.ts` contracts.
 */
export const directCrud = cached1(
	<Provider extends CUD<any> & { from: (...args: any[]) => QuerySource<any> }>(
		executor: Provider
	): DirectProvider<Provider> => {
		let provider: DirectProvider<Provider>
		provider = overProto(executor, {
			from(...args: Parameters<Provider['from']>) {
				const source = executor.from.apply(provider, args)
				return 'handle' in source
					? overProto(source as WriteTarget<object>, directPrototype(provider))
					: source
			},
		}) as unknown as DirectProvider<Provider>
		return provider
	}
)
