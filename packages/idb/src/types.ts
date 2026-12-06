/** Field index declaration inside a store schema. */
export interface IndexedDbIndexDecl {
	name: string
	keyPath: string | string[]
	options?: { unique?: boolean; multiEntry?: boolean }
}
/** Object-store declaration: created in `onupgradeneeded` when missing. */
export interface IndexedDbStoreDecl {
	keyPath?: string | string[] | null
	autoIncrement?: boolean
	indexes?: IndexedDbIndexDecl[]
}
/** Provider configuration: database plus the stores it may query. */
export interface IndexedDbConfig {
	dbName: string
	version?: number
	stores: Record<string, IndexedDbStoreDecl>
}
/** Cursor diagnostics hook (tests spy on cursor/index opening). */
export interface IndexedDbDiagnostics {
	openCalls: { store: string; index: string | null; range: string | null }[]
	scanned: number
	takeLimit: number | null
}
