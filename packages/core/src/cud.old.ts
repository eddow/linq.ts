import { AQuerySource, type QuerySource } from './query'

export type Predicate<Entry> = (item: Entry) => boolean
export type Example<Entry> = Partial<Entry> // undefined=ignore, null=IS NULL, {} needs allowFullTable:true
export type Selection<Entry> = Example<Entry> | Predicate<Entry>
export type Updater<Entry> = Partial<Entry> | ((cur: Entry) => Partial<Entry>)
export type Upserter<Entry> =
	| Entry
	| Partial<Entry>
	| ((cur: Entry | undefined) => Entry | Partial<Entry>)

export interface WriteOpts {
	/** required when Selection is {} */
	allowFullTable?: boolean
	/** throws if more than one row affected or none */
	forceUnique?: boolean
}

// Root only. where()/select()/join()/etc. return plain QuerySource/SyncQuerySource.
export interface TableSource<Entry extends object> extends QuerySource<Entry> {
	readonly db: CUD
	/** Opaque root handle. Array: live Entry[] ref. Knex: { knex, tableName }. Views have none. */
	readonly handle: unknown
	/** Sugar: delegates to this.db.insert(this, ...) */
	insert(items: Entry | Entry[], o?: { returning?: false }): Promise<number>
	insert(items: Entry | Entry[], o: { returning: true }): Promise<Entry[]>
	/** Sugar: delegates to this.db.update(this, ...) */
	update(
		sel: Selection<Entry>,
		set: Updater<Entry>,
		o?: WriteOpts & { returning?: false }
	): Promise<number>
	update(
		sel: Selection<Entry>,
		set: Updater<Entry>,
		o: WriteOpts & { returning: true }
	): Promise<Entry[]>
	/** Sugar: delegates to this.db.delete(this, ...) */
	delete(sel: Selection<Entry>, o?: WriteOpts & { returning?: false }): Promise<number>
	delete(sel: Selection<Entry>, o: WriteOpts & { returning: true }): Promise<Entry[]>
	/** Sugar: delegates to this.db.upsert(this, ...) */
	upsert(
		sel: Selection<Entry>,
		data: Upserter<Entry>,
		o?: WriteOpts & { returning?: false }
	): Promise<number>
	upsert(
		sel: Selection<Entry>,
		data: Upserter<Entry>,
		o: WriteOpts & { returning: true }
	): Promise<Entry[]>
}

export interface CUD {
	insert<Entry extends object>(
		t: TableSource<Entry>,
		items: Entry | Entry[],
		o?: { returning?: false }
	): Promise<number>
	insert<Entry extends object>(
		t: TableSource<Entry>,
		items: Entry | Entry[],
		o: { returning: true }
	): Promise<Entry[]>

	update<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		set: Updater<Entry>,
		o?: WriteOpts & { returning?: false }
	): Promise<number>
	update<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		set: Updater<Entry>,
		o: WriteOpts & { returning: true }
	): Promise<Entry[]>

	delete<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		o?: WriteOpts & { returning?: false }
	): Promise<number>
	delete<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		o: WriteOpts & { returning: true }
	): Promise<Entry[]>

	upsert<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		data: Upserter<Entry>,
		o?: WriteOpts & { returning?: false }
	): Promise<number>
	upsert<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		data: Upserter<Entry>,
		o: WriteOpts & { returning: true }
	): Promise<Entry[]>
}

// The editor. Array provider holds the store object, Knex holds the connection.
export interface Database extends CUD {
	from<Entry extends object>(root: never): TableSource<Entry>
	// later, no change to the 4 verbs:
	createTransaction(): Promise<EditSession>
}
export interface EditSession extends CUD {
	commit(): Promise<void>
	rollback(): Promise<void> // Array: discard staged copy; Knex: trx.rollback
}

/** Central Example vs Predicate discriminator for providers. */
export function isExample<Entry>(sel: Selection<Entry>): sel is Example<Entry> {
	return typeof sel !== 'function'
}

/** Central {} guard: empty Example matches everything. */
export function assertSelectionAllowed(sel: Selection<unknown>, o?: WriteOpts): void {
	if (isExample(sel) && Object.keys(sel).length === 0 && !o?.allowFullTable) {
		throw new Error(
			'Empty example matches the whole table: pass { allowFullTable: true } to confirm.'
		)
	}
}
/**
 * Table-side sugar implemented once: every TableSource delegates to its own db.
 * Providers extend this instead of AQuerySource directly, so lib/db handles
 * (users, orders, ...) get t.insert/t.update/t.delete/t.upsert for free.
 */
export abstract class ATableSource<Entry extends object>
	extends AQuerySource<Entry>
	implements TableSource<Entry>
{
	abstract readonly db: Database
	abstract readonly handle: unknown

	insert(items: Entry | Entry[], o?: { returning?: false }): Promise<number>
	insert(items: Entry | Entry[], o: { returning: true }): Promise<Entry[]>
	insert(items: Entry | Entry[], o?: { returning?: boolean }): Promise<number | Entry[]> {
		return (this.db as CUD).insert(this, items, o as { returning: true })
	}

	update(
		sel: Selection<Entry>,
		set: Updater<Entry>,
		o?: WriteOpts & { returning?: false }
	): Promise<number>
	update(
		sel: Selection<Entry>,
		set: Updater<Entry>,
		o: WriteOpts & { returning: true }
	): Promise<Entry[]>
	update(
		sel: Selection<Entry>,
		set: Updater<Entry>,
		o?: WriteOpts & { returning?: boolean }
	): Promise<number | Entry[]> {
		return (this.db as CUD).update(this, sel, set, o as WriteOpts & { returning: true })
	}

	delete(sel: Selection<Entry>, o?: WriteOpts & { returning?: false }): Promise<number>
	delete(sel: Selection<Entry>, o: WriteOpts & { returning: true }): Promise<Entry[]>
	delete(
		sel: Selection<Entry>,
		o?: WriteOpts & { returning?: boolean }
	): Promise<number | Entry[]> {
		return (this.db as CUD).delete(this, sel, o as WriteOpts & { returning: true })
	}

	upsert(
		sel: Selection<Entry>,
		data: Upserter<Entry>,
		o?: WriteOpts & { returning?: false }
	): Promise<number>
	upsert(
		sel: Selection<Entry>,
		data: Upserter<Entry>,
		o: WriteOpts & { returning: true }
	): Promise<Entry[]>
	upsert(
		sel: Selection<Entry>,
		data: Upserter<Entry>,
		o?: WriteOpts & { returning?: boolean }
	): Promise<number | Entry[]> {
		return (this.db as CUD).upsert(this, sel, data, o as WriteOpts & { returning: true })
	}
}

/**
 * Editor-side guard implemented once: every CUD entry checks ownership
 * (t.db === this).
 * Providers implement doInsert/doUpdate/doDelete/doUpsert only.
 */
export abstract class ACud implements CUD {
	protected abstract check<Entry extends object>(t: TableSource<Entry>): void

	insert<Entry extends object>(
		t: TableSource<Entry>,
		items: Entry | Entry[],
		o?: { returning?: false }
	): Promise<number>
	insert<Entry extends object>(
		t: TableSource<Entry>,
		items: Entry | Entry[],
		o: { returning: true }
	): Promise<Entry[]>
	insert<Entry extends object>(
		t: TableSource<Entry>,
		items: Entry | Entry[],
		o?: { returning?: boolean }
	): Promise<number | Entry[]> {
		this.check(t)
		return this.doInsert(t, items, o)
	}
	protected abstract doInsert<Entry extends object>(
		t: TableSource<Entry>,
		items: Entry | Entry[],
		o?: { returning?: boolean }
	): Promise<number | Entry[]>

	update<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		set: Updater<Entry>,
		o?: WriteOpts & { returning?: false }
	): Promise<number>
	update<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		set: Updater<Entry>,
		o: WriteOpts & { returning: true }
	): Promise<Entry[]>
	update<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		set: Updater<Entry>,
		o?: WriteOpts & { returning?: boolean }
	): Promise<number | Entry[]> {
		this.check(t)
		assertSelectionAllowed(sel, o)
		return this.doUpdate(t, sel, set, o)
	}
	protected abstract doUpdate<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		set: Updater<Entry>,
		o?: WriteOpts & { returning?: boolean }
	): Promise<number | Entry[]>

	delete<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		o?: WriteOpts & { returning?: false }
	): Promise<number>
	delete<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		o: WriteOpts & { returning: true }
	): Promise<Entry[]>
	delete<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		o?: WriteOpts & { returning?: boolean }
	): Promise<number | Entry[]> {
		this.check(t)
		assertSelectionAllowed(sel, o)
		return this.doDelete(t, sel, o)
	}
	protected abstract doDelete<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		o?: WriteOpts & { returning?: boolean }
	): Promise<number | Entry[]>

	upsert<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		data: Upserter<Entry>,
		o?: WriteOpts & { returning?: false }
	): Promise<number>
	upsert<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		data: Upserter<Entry>,
		o: WriteOpts & { returning: true }
	): Promise<Entry[]>
	upsert<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		data: Upserter<Entry>,
		o?: WriteOpts & { returning?: boolean }
	): Promise<number | Entry[]> {
		this.check(t)
		assertSelectionAllowed(sel, o)
		return this.doUpsert(t, sel, data, o)
	}
	protected abstract doUpsert<Entry extends object>(
		t: TableSource<Entry>,
		sel: Selection<Entry>,
		data: Upserter<Entry>,
		o?: WriteOpts & { returning?: boolean }
	): Promise<number | Entry[]>
}

/**
 * Editor-side guard implemented once: every CUD entry checks ownership
 * (t.db === this).
 * Providers implement doInsert/doUpdate/doDelete/doUpsert only.
 */
export abstract class ADatabase extends ACud implements Database {
	abstract from<Entry extends object>(root: never): TableSource<Entry>

	protected check<Entry extends object>(t: TableSource<Entry>): void {
		if (t.db !== this) {
			throw new Error('Table belongs to another Database than this.')
		}
	}
	abstract createTransaction(): Promise<EditSession>
}

export abstract class AEditSession extends ACud implements EditSession {
	abstract readonly db: ADatabase
	protected check<Entry extends object>(t: TableSource<Entry>): void {
		if (t.db !== this.db) {
			throw new Error('Table belongs to another Database than this EditSession.')
		}
	}
	abstract commit(): Promise<void>
	abstract rollback(): Promise<void>
}
