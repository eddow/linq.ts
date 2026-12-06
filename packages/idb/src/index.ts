// Browser-first IndexedDB provider: same QuerySource surface as in-memory/Knex.
// See README.md for usage; design in openspec/changes/add-indexeddb-provider.

export { IndexedDbCrudTarget } from './cud'
export { IndexedDbProvider, IndexedDbQueryProvider, IndexedDbTransaction } from './provider'
export { IndexedDbQuerySource } from './source'
export type {
	IndexedDbConfig,
	IndexedDbDiagnostics,
	IndexedDbIndexDecl,
	IndexedDbStoreDecl,
} from './types'
