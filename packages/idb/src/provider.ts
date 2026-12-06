import {
	ACud,
	assertReadableSource,
	type CUD,
	type IterableRoot,
	MemQuerySource,
	type QueryProvider,
	type QuerySource,
	type Transaction,
	type TransactionalCUD,
	type WriteCommand,
	type WriteTarget,
} from '@linq.ts/core/provide'
import { IndexedDbCrudTarget, runIdbCommand } from './cud'
import { IndexedDbQuerySource } from './source'
import type { IndexedDbConfig, IndexedDbDiagnostics } from './types'

function* rangeGen(start: number, count: number): Generator<number> {
	for (let i = 0; i < count; i++) yield start + i
}
function* repeatGen<T>(value: T, count: number): Generator<T> {
	for (let i = 0; i < count; i++) yield value
}

export class IndexedDbProvider
	extends ACud<string>
	implements QueryProvider, TransactionalCUD<string>
{
	get owner(): this {
		return this
	}
	constructor(
		private readonly config: IndexedDbConfig,
		private readonly diagnostics?: IndexedDbDiagnostics
	) {
		super()
	}
	get __diagnostics(): IndexedDbDiagnostics | undefined {
		return this.diagnostics
	}
	get __config(): IndexedDbConfig {
		return this.config
	}
	from<Entry>(storeName: string): IndexedDbQuerySource<Entry> {
		if (!this.config.stores[storeName])
			throw new Error(
				`IndexedDB store '${storeName}' is not declared in the provider schema (db '${this.config.dbName}'). Declare it under \`stores: { ${storeName}: { ... } }\`.`
			)
		return new IndexedDbQuerySource<Entry>(this.config, storeName, [], this.owner, this.diagnostics)
	}
	store<Entry extends object>(storeName: string): IndexedDbCrudTarget<Entry> {
		if (!this.config.stores[storeName])
			throw new Error(
				`IndexedDB store '${storeName}' is not declared in the provider schema (db '${this.config.dbName}'). Declare it under \`stores: { ${storeName}: { ... } }\`.`
			)
		return new IndexedDbCrudTarget<Entry>(this.config, storeName, [], this, this.diagnostics)
	}
	range(start: number, count: number): QuerySource<number> {
		if (!Number.isInteger(start) || !Number.isInteger(count) || count < 0)
			throw new Error(
				`range(start, count) requires integers with count >= 0, got ${start}, ${count}`
			)
		return MemQuerySource.from(
			{ [Symbol.iterator]: () => rangeGen(start, count) } as IterableRoot<number>,
			this.owner
		)
	}
	repeat<T>(value: T, count: number): QuerySource<T> {
		if (!Number.isInteger(count) || count < 0)
			throw new Error(`repeat(value, count) requires count >= 0, got ${count}`)
		return MemQuerySource.from(
			{ [Symbol.iterator]: () => repeatGen(value, count) } as IterableRoot<T>,
			this.owner
		)
	}
	empty<T>(): QuerySource<T> {
		return MemQuerySource.from([] as IterableRoot<T>, this.owner)
	}
	beginTransaction(): Promise<IndexedDbTransaction> {
		return Promise.resolve(new IndexedDbTransaction(this, this.config))
	}
	protected doExecute<Target extends object, Source>(
		target: WriteTarget<Target, string>,
		command: WriteCommand<Target, Source>,
		result: 'count'
	): Promise<number>
	protected doExecute<Target extends object, Source>(
		target: WriteTarget<Target, string>,
		command: WriteCommand<Target, Source>,
		result: 'rows'
	): Promise<readonly Target[]>
	protected doExecute<Target extends object, Source>(
		target: WriteTarget<Target, string>,
		command: WriteCommand<Target, Source>,
		result: 'count' | 'rows'
	): Promise<number | readonly Target[]> {
		if (command.kind === 'mergeFrom') {
			assertReadableSource(command.source, 'mergeFrom')
			throw new Error(
				'IndexedDB mergeFrom is not supported: multi-store atomic transactions need shared IDBDatabase scope the provider does not coordinate. Stage reads per store and write per-store instead.'
			)
		}
		return runIdbCommand(this.config, target, command, result)
	}
}
export class IndexedDbQueryProvider extends IndexedDbProvider {}

export class IndexedDbTransaction extends ACud<string> implements Transaction<string> {
	private settled = false
	constructor(
		private readonly parent: IndexedDbProvider,
		private readonly config: IndexedDbConfig
	) {
		super()
	}
	get owner(): CUD<string> {
		return this.parent.owner
	}
	query<Entry extends object>(target: WriteTarget<Entry, string>): QuerySource<Entry> {
		if (this.settled) throw new Error('Transaction has already been committed or rolled back.')
		if (target.owner !== this.owner)
			throw new Error('Write target belongs to another CUD executor.')
		return this.parent.from<Entry>(target.handle)
	}
	protected doExecute<Target extends object, Source>(
		t: WriteTarget<Target, string>,
		c: WriteCommand<Target, Source>,
		r: 'count'
	): Promise<number>
	protected doExecute<Target extends object, Source>(
		t: WriteTarget<Target, string>,
		c: WriteCommand<Target, Source>,
		r: 'rows'
	): Promise<readonly Target[]>
	protected async doExecute<Target extends object, Source>(
		t: WriteTarget<Target, string>,
		c: WriteCommand<Target, Source>,
		r: 'count' | 'rows'
	): Promise<number | readonly Target[]> {
		if (this.settled)
			return Promise.reject(new Error('Transaction has already been committed or rolled back.'))
		if (c.kind === 'mergeFrom') {
			assertReadableSource(c.source, 'mergeFrom')
			throw new Error(
				'IndexedDB mergeFrom is not supported: multi-store atomic transactions need shared IDBDatabase scope the provider does not coordinate. Stage reads per store and write per-store instead.'
			)
		}
		return runIdbCommand(this.config, t, c, r)
	}
	async commit(): Promise<void> {
		if (this.settled) throw new Error('Transaction has already been committed or rolled back.')
		this.settled = true
	}
	async rollback(): Promise<void> {
		if (this.settled) throw new Error('Transaction has already been committed or rolled back.')
		this.settled = true
	}
}
