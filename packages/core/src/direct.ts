// One cud-engine: the provider-agnostic direct-write mixin.
// Compose in userland: `directCrud(memProvider)` / `directCrud(knexProvider)`
// expose `insert/update/delete/upsert/mergeFrom` (+Get) on writable roots.
// This entry imports no provider — both sides only share `cud`/`query` contracts.

export type {
	CUD,
	guardScopedQuery,
	Match,
	Patch,
	ScopedTransaction,
	ScopedTransactionalCUD,
	Transaction,
	TransactionalCUD,
	WriteCommand,
	WriteTarget,
	WriteTargetBinding,
} from './cud'
export { getWriteBinding, requireWriteBinding, WRITE_TARGET_BINDING } from './cud'
export {
	type DirectProvider,
	type DirectStore,
	type DirectTable,
	type DirectTransactionTargets,
	type DirectWrites,
	directCrud,
	type EntryOfTarget,
	type WithDirectTransaction,
} from './direct-crud'
export type { PendingWriteOptions, WriteCommandOptions } from './write-only'
export { normalizeWriteOptions, writeOptions } from './write-only'
