// End-user surface: in-memory query roots plus the writable `MemCrudProvider`.
//
// `from(...)` here is the mem overload — writable for object collections,
// read-only otherwise — so `export from(...) { return MemProvider.from(...) }`
// holds by construction. Ships the plain provider only; compose with an engine
// in userland (`directCrud(MemCrudProvider.instance)` from `./direct`) for
// `insert/update/...` methods on roots.
// Also re-exports the `QuerySource` shapes end-users program against, so this
// entry replaces `./query` for consumers.

export type {
	CUD,
	Match,
	Patch,
	Transaction,
	TransactionalCUD,
	WriteCommand,
	WriteTarget,
	WriteTargetBinding,
} from './cud'
export { getWriteBinding, requireWriteBinding, WRITE_TARGET_BINDING } from './cud'
export * from './mem'
export { DirectQuerySource, empty, MemQuerySource, range, repeat } from './mem-linq'
export {
	asPredicate,
	assertIterableRoot,
	buildDictionary,
	buildHashSet,
	buildLookup,
	compareBy,
	elementAtOrDefaultImpl,
	firstOrDefaultImpl,
	type IndexedPredicate,
	InvalidOperationException,
	type IterableRoot,
	isSupportedPartialValue,
	type JoinKind,
	lastOrDefaultImpl,
	matchesSnapshot,
	normalizeIndexedPredicate,
	normalizeOptionalPredicate,
	normalizePredicateToDbValue,
	normalizeRequiredPredicate,
	type Ordering,
	type Predicate,
	partialToDbValue,
	type QueryProvider,
	type QuerySource,
	type SyncQuerySource,
	singleOrDefaultImpl,
	snapshotPartial,
	snapshotToDbValue,
	stableKey,
	throwEmpty,
	throwMoreThanOne,
	throwOutOfRange,
	validateIndexArg,
} from './query'
export type {
	PendingWriteOptions,
	WriteCommandOptions,
	WriteExecutor,
	WriteResultMode,
} from './write-only'
export {
	assertReadableSource,
	cloneSnapshot,
	isWriteOnlySource,
	normalizeWriteOptions,
	WRITE_ONLY_SOURCE,
	WriteOnlyQuerySource,
	writeOptions,
} from './write-only'
