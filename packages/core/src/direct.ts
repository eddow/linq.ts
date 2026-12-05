// One cud-engine: the provider-agnostic direct-write mixin.
// Compose in userland: `directCrud(memProvider)` / `directCrud(knexProvider)`
// expose `insert/update/delete/upsert/mergeFrom` (+Returning) on writable roots.
// This entry imports no provider — both sides only share `cud`/`query` contracts.

export type {
	CUD,
	Match,
	Patch,
	Transaction,
	TransactionalCUD,
	WriteCommand,
	WriteTarget,
} from './cud'
export { type DirectProvider, type DirectWrites, directCrud } from './direct-crud'
