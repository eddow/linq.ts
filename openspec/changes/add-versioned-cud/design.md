# Design

## Context

See proposal.md for motivation and specs for behavior. CUD currently returns counts or row snapshots, with no expected-version command property. Direct write options forward expected-cardinality/full-table flags. Providers implement ownership, transaction execution, and their own matching. Knex has schema inspection available through its underlying client. Memory collections and IndexedDB store declarations have no complete field schema.

The EFL proposal introduces atomic batches and mapped read/write entities. The direct transaction work introduces scoped query roots. Version enforcement must cross both paths. IndexedDbTransaction currently calls independently committed runIdbCommand operations, so its settled flag cannot guarantee versioned multi-command rollback. Its native transaction/batch refactor is planned in add-efl-engine and is a prerequisite for this integration.

## Goals / Non-Goals

Support `versioned(provider, 'version')` below directCrud or entityFrameworkLight, with all three providers supplying atomic version operations. Keep request/UI resolution based on a client-held last-known version. No original-value snapshots, server-side merge decisions, retained conflict sessions, or automatic overwrite/retry are introduced. Initial writes target complete identities, while inserts can contain several rows under existing insertion semantics.

## Decisions

### Shared commands and composition

Add `version?: number` to shared update/delete command metadata and corresponding direct update/delete options. This is the expected stored version, separate from the patch and identity. Example direct call is `users.update({ id }, { age: 34 }, { version: 2 })`. EFL emits this metadata automatically from its loaded version field. Its version field is engine-managed when composed with versioned and omitted from dirty patches. Unwrapped providers retain existing behavior and versioned delegates commands unchanged for confirmed unversioned targets.

Export the wrapper and conflict types from `@linq.ts/core/versioned` with ESM/CJS and declaration entries. It imports shared contracts only. Providers expose optional version metadata and atomic conditional-write capabilities through the provider entry, and do not import the wrapper or engines. Preserve concrete root factory methods and root entry types. Use wrapper-owned stable provenance with explicit rebinding across plain/scoped roots and transactions. Ensure repeat composition with the same provider/field is stable, and reject stacking different version fields on the same wrapper to avoid double increments.

### Metadata and identities

Define shared target metadata containing authoritative field existence/type, unique key fields, and a readable current-row projection. Expose a declaration API for schemaless provider targets that can register field and key metadata independently of versioned. Knex discovers column and primary-key information, caching by provider/resource identity. Invalidate metadata explicitly when applications change schemas. Memory and IndexedDB use declared fields/keys and never inspect one row to decide activation. Unknown field metadata must not silently disable enforcement.

For SQL tables with no discoverable primary key, require an explicit unique-key declaration. Validate a match as exactly all key fields with defined values, allowing composite keys, and reject additional non-key conditions or arbitrary callback predicates for this initial protocol. A record with null/missing/invalid version is an explicit data/configuration error. Never initialize existing rows silently. Legacy applications must backfill valid numeric versions themselves before activation.

Metadata belongs to resource identity, while readable conflict shape belongs to the target binding. EFL view mappings provide the authorized read source and field mapping, including version aliases through dbName. The conditional write uses the base target and the conflict materializer uses the bound readable projection. Raw direct table roots retain their ordinary table-readable shape. If a view hides or cannot retrieve the current identity/version, reject its versioned write binding before mutation. There is no fallback to select-all when a readable projection is restricted.

### Versions and result protocol

Use positive JavaScript safe integers. Default inserted version is 1, an explicit initial 1 is accepted, and other values reject. SQL adapters normalize integer driver results without precision loss and validate compatible column types. The wrapper owns update increments. Object and function patches must reject attempts to write the configured field, including aliased mappings. Reject overflow before mutation. Even an otherwise empty accepted update advances its version once.

Success retains execute's count and executeReturning's row snapshots. Backend examples use returning results to build `{ id, version }` responses without a second racy read. Conflict reporting uses a typed error with a plain serializable payload containing kind, resource identity, key tuple/object, expectedVersion, and current projected row. Missing entities use a distinct kind and current null. Optional serialization helpers copy only protocol fields. Error instanceof checks remain convenient in-process, while HTTP adapters choose response status and body.

A conflict response is a point-in-time current readable record. Another writer may advance it before the UI resubmits, which simply produces another conflict. No baseline is sent or retained. The client owns its original record, proposed patch, merge presentation, and chosen resolution.

### Provider atomic execution

Add an optional provider primitive for conditional single-identity writes and consistent current-row capture, usable both standalone and within transaction/batch executors. The wrapper validates protocol metadata and delegates atomic work. Merely adding version to an existing match is insufficient because current matching and rollback paths differ across providers.

Knex performs identity lookup and version comparison under the native transaction's appropriate lock/isolation, followed by a guarded SQL update/delete with bound identity and expected version. The increment occurs in SQL. Use RETURNING where reliable or protected post-read on the same transaction. SQLite uses its supported transaction/write locking behavior and treats busy/serialization failures as execution failures unless a fresh read confirms a protocol conflict. Capture conflict rows under the correct mapping before releasing scope. An isolation/serialization failure is not automatically mislabeled as a version mismatch. Do not query another pooled connection while holding a transaction.

IndexedDB reads, compares, patches/increments or deletes, and captures the current readable row inside one native readwrite transaction on the affected stores. Refactor command execution to accept that transaction, reusing the atomic batch infrastructure planned by EFL. Keep requests in the active event lifecycle. Reject unsupported scope before opening mutations. A conflict aborts the enclosing automatic batch. Standalone conflict captures are detached before the transaction ends.

Memory uses per-handle coordination shared across versioned wrappers for the same provider resource. Check expected versions at operation and at staged commit. During commit, validate all tracked expected versions against live records and apply changes in the same synchronous critical section, before any collection replacement. Validate the entire affected scope first to avoid partial commit. A conflict leaves live collections unchanged. Protect staged rows from being overwritten by out-of-date copies, including unrelated changes in a staged handle, using resource revision validation or staged operation replay with version checks. External mutation of backing arrays bypasses the plugin and must be documented as outside its managed-write protocol.

### Transaction and EFL integration

Wrap beginTransaction and scoped transaction creation so returned executors enforce the same metadata and version protocol. On conflict, mark an explicit transaction failed and require rollback, preventing a caller from catching the error then committing preceding writes. Automatic direct callbacks and EFL batches roll back automatically. Never publish staged versions as committed entity state.

Pass expected versions through EFL atomic batch preparation and provider execution, with conflict payload propagation across rollback. EFL's normal commit-aware baseline publication accepts version values only on successful commit. A failed save keeps the loaded version and proposed edits. Callers may serialize the conflict and dispose the session. A later request reads/resolves against the latest known version. It must not replace the client's supplied expected version with a newer value loaded by that request, which would silently weaken the protocol. Expose `session.users.expectVersion(entity, clientVersion)` on versioned EFL sets to set per-entity pending write metadata when serving FE patch requests. Validate this override as an expected version without mutating the entity's loaded field, and clear it after successful commit.

On versioned targets, reject EFL remove(partial) because it has no loaded expected version, and allow loaded entity.delete(). Reject upsert, mergeFrom, broad update/delete, and full-table opt-ins with an explanatory error. A batch of separately versioned identity operations remains allowed and atomic where batch scope is supported. Preserve unversioned target command behavior.

### Documentation and defaults

Create docs-site /cud-engines/versioned with direct composition, custom field configuration, provider metadata declarations, EFL composition, frontend round trips, typed errors, deleted rows, version initialization/backfill, transaction behavior, and unsupported commands. Update navigation/search, snippets, package README, and provider guidance. Explicitly document that all participating writers must preserve the version protocol. No automatic schema migration is performed.

## Risks / Trade-offs

- A wrapper can be bypassed by direct database writes. Document the managed-writer requirement and do not claim guarantees for external unversioned writes.
- Metadata caches can become stale after schema changes. Provide explicit invalidation and test fresh discovery.
- Version compares must cover staged commit as well as command execution. Exercise competing memory transactions and native concurrent requests.
- Transaction errors can obscure conflicts or leak versions from rolled-back work. Capture serializable conflict data before cleanup and publish success results only after commit.
- Restricted view mappings need correct conflict reads. Test omitted password hashes, renamed version fields, and stale records outside the view projection.
- Integer versions can repeat if a deleted identity is reused with version 1. Document this initial identity-reuse limitation. Lifetime-unique revision tokens are a separate extension.

## Migration Plan

Deliver shared additive metadata/conditional-write contracts, adapters, wrapper, engine forwarding, and docs together. Coordinate atomic batch work with add-efl-engine and scoped transactions with add-direct-crud-transactions. Existing unwrapped callers opt in explicitly. Validate/backfill existing version columns through application-controlled migration before activation. Run plain-provider regressions and package import/export checks alongside versioned concurrency tests.
