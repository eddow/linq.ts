# Design

## Context

See proposal.md for motivation and specs for acceptance behavior. Core currently exposes a provider-independent CUD contract and a direct engine entry. Engines and providers share contracts without importing each other. QuerySource implementations clone query state and parse selectors through DbValue. LQ desugars to those ordinary operators. Existing object projection typing and SQL result reconstruction do not carry entity origin.

Memory transactions stage collection copies and KnexTransaction executes on one Knex connection. IndexedDbTransaction currently calls runIdbCommand per operation, with commit/rollback only marking the wrapper settled. It cannot provide an atomic multi-command save. The provider-indexeddb delta deliberately replaces its cross-store rejection policy for declared atomic batches in one database.

The partial-query-predicates change supplies single({ id }) and related forms. The direct transaction change supplies useful scope concepts, but EFL owns an explicit session lifecycle and saves through shared contracts.

## Goals / Non-Goals

Implement the settled entity session API with provider-independent state and predictable persistence. Default table/store resources come from registry names, with explicit bindings for memory collections and views. Keep user getters/setters responsible for relationship behavior. Concurrency automation, relationship cascades, automatic request middleware, implicit query flushing, and a new get lookup are separate concerns.

## Decisions

### Registration and construction

Add `@linq.ts/core/efl` exporting entityFrameworkLight, entity, field, entities, and public session/entity types. Register through `entityFrameworkLight(provider, { users: User })`. An explicit descriptor `entities(User, { source, target, keyMap, fields })` handles views and provider resources requiring configuration. Bare class registration resolves a resource using the registry name through an optional shared provider binding capability. Memory uses explicit source/target bindings, Knex resolves table names, and IndexedDB resolves store names.

Use standard class/auto-accessor decorators supported by the current TypeScript configuration. `@field({ key: true, dbName: 'user_id' })` records persistent field metadata and wraps access. Add `@entity` to enforce construction through a private engine permit. An accessor-only scheme cannot reliably reject new User() when there are no initializers, which motivates the class decorator. The factory uses Reflect.construct with a narrowly scoped internal construction token and attaches per-instance WeakMap state. Reject constructors requiring arguments, duplicate dbName mappings, reserved delete member collisions, private/static persistent accessors, and missing keys during registration. Document zero-argument, side-effect-free constructors. Preserve prototypes and user methods. A constructor guard is runtime enforcement, since a class decorator cannot remove a public constructor from TypeScript's type.

Decorators register metadata without requiring reflect-metadata or inferring runtime column types. The returned entity type augments InstanceType with delete() while requiring no base class. Multiple key fields form an ordered composite key. An optional generated field flag identifies database-supplied values, allowing create input typing to be augmented by explicit descriptor types when decorator metadata alone cannot express required versus generated keys. Initial create accepts partial mapped values with runtime validation because decorators cannot change structural input types.

### State and tracking

A factory freezes validated registration metadata. Every openSession creates its own identity map keyed by registration identity plus serialized key tuple. Store loaded-field flags, baseline snapshots, current values, status, and pending operations separately. Different view registrations remain distinct cache namespaces even when sharing a table. Create assigns a temporary local identity until commit supplies the permanent key. Assignments to loaded keys reject. Accessor writes compare against snapshots with existing value equality and clear dirty flags when reverted. Assignment tracking is shallow, so nested mutable values require reassignment and documentation.

Queries evaluate the provider's persisted rows. On materialization, refresh loaded clean fields and preserve dirty values and baselines. Do not silently overlay unsaved inserts/deletes into query membership. Existing cached identity values may therefore differ from the persisted predicate that selected them. Provide entity-set reload(entity) as the explicit discard-and-refresh operation, returning a missing result when its source no longer contains the entity. Reject reload of pending-created/deleted entities. User relationship getters may capture session sets, use methods, or return promises according to the author's design.

### Query provenance and mappings

Add an optional engine-neutral result-shape contract in shared query infrastructure. Describe plain/scalar results, registered entity occurrences with mapped identity fields, and nested shapes. Entity origins are opaque engine-supplied tokens. Select/join result analysis uses existing selector IR to retain whole-range-variable origins, drop them for computed/scalar projections, and compose nested shapes. Each provider preserves descriptors through cloning, ordering, filtering, windows, and supported set/group operations. Validate incompatible shapes before executing set operations. Materialization callbacks run at entity-bearing leaves after decoding provider results.

Do not infer entities by the presence of id/name fields, and do not materialize every source before a remote join. SQL explicitly selects mapped columns, aliases hidden identity/discriminator columns safely, reconstructs nested shapes, and detects null inner entities by their complete key. Memory and IndexedDB carry the same result descriptions through their local execution and materialization paths. Terminal/iterator paths must all use materialization, including first/single/last, minBy/maxBy, collections, and group results. Pure aggregates stay ordinary values. Ordinary provider results remain plain unless an engine opts into this contract.

Rewrite decorated property references using registration field metadata before provider compilation, so where/order/join/select and partial matches use dbName correctly. Resolve view properties against the view source and writes against explicit target mappings. Always project only mapped read columns plus declared identity data, avoiding download of omitted secrets. Require complete keys for entity-bearing results. A scalar or reconstructed object never becomes tracked merely because it resembles an entity. Test both direct query operators and LQ desugaring without adding grammar.

### Views and permissions

A view descriptor with source and no target is read-only, with accessor edits and persistence operations rejecting. Writable view descriptors declare target, identity mapping, and permitted writable fields explicitly. Validate mappings at registration, and reject generated/computed fields configured as ordinary writable inputs. The engine submits patches containing only mapped dirty fields and key matches. It never writes a full entity object back to a table.

### Atomic flush capability

Add an optional provider-neutral atomic command batch contract alongside CUD. Its input is a fully prepared ordered batch of target/command/result requests and declared resource scope. Its result exposes affected counts, generated keys, and identities needed to reconcile deletes. Preparation validates ownership, mappings, supported result modes, and resource capabilities before mutation. The provider guarantees rollback of the complete batch on failure and resolves results only after commit. This shared capability can later serve other engines and does not embed EFL imports in providers.

Memory reuses staged transactions and gains safe generated-value behavior only through explicit mapping strategies, requiring supplied keys otherwise. Knex uses one native transaction and executeReturning where its dialect can reliably retrieve required generated values or deleted identities. IndexedDB opens one native readwrite transaction for every affected store in the same database. Refactor command execution to accept an existing native transaction. Queue commands and request continuations within its active event lifecycle, abort on any failure, and resolve only on completion. Never emulate this batch by sequential independently committed calls. Reject generated/result modes or scopes the provider cannot guarantee before starting writes.

### Save ordering and reconciliation

Session save prepares inserts, key-based dirty updates, instance deletions, then queued partial deletions, in stable registration and enqueue order. It supports manually assigned foreign keys and no automatic dependency graph. A bulk match is evaluated against transactional state at its command position, so it can delete a preceding insertion/update if that now matches. create followed by delete cancels before preparation. Update and instance-delete matches require one row under existing CUD cardinality handling, without adding version-field automation.

Reject empty/undefined-only bulk deletion matches at enqueue. Snapshot matches and values for the batch. Request affected delete identities inside the batch to reconcile cache entries accurately. Where a provider cannot return deleted keys directly, identify them within the same transaction before deleting. After commit, publish generated values, remove deleted identities, and accept saved baselines. Until then keep public keys and baselines untouched. Rollback retains pending work and temporary identities. Empty save is a no-op returning zero. saveChanges returns the total affected count. Reject overlapping saves, mutation/disposal during an active save, and saves after disposal. A failure whose commit outcome is uncertain faults the session and requires disposal instead of unsafe automatic retry.

### Request lifecycle and documentation

Dispose is synchronous and idempotent while idle, releases cached references, and guards later session execution, entity mutations, and escaped lazy query execution. Detached scalar snapshots remain usable, as do reads of already-held entity values. Explicit save can be used repeatedly. Successful earlier saves persist even when later request work fails. Document try/finally lifecycle with save awaited before delivering the response and user-defined criteria for successful responses.

Add docs-site /cud-engines/efl with runnable memory, Knex, and IndexedDB examples, view mappings, decorator options, provenance examples selecting each join side, cached refresh, bulk deletion ordering, generated-key constraints, and relationship examples. Explain shallow mutation tracking and persisted-query membership. Update navigation/search, snippets and highlighting, package READMEs and engine listings.

## Risks / Trade-offs

- Query provenance crosses provider cloning, terminal execution, and SQL reconstruction. An operator/materializer matrix and existing plain-query regression suites prevent accidental entity promotion or identity loss.
- Runtime class instrumentation affects constructor expectations. Enforce and test construction rules and preserve prototype behavior.
- SQL generated-key/returning capabilities vary. Validate required modes before mutation and exercise an unsupported dialect fixture.
- IndexedDB lifetime rules make awaited external work unsafe inside native transactions. Prepare batch data first and execute request continuations without unrelated awaits.
- Baseline publication before commit would corrupt retries. Buffer results and test late failures across multiple targets and generated keys.
- Overlapping registrations can map one stored row twice. Cache namespaces are intentionally explicit, and applications must coordinate conflicting edits across registrations.

## Migration Plan

Deliver shared additive capabilities and provider adapters, followed by EFL and docs. Coordinate with partial predicates and direct transaction planning at shared contract boundaries. Verify engine/provider imports, ESM/CJS exports, decorator output, and plain-provider regressions. Existing applications opt into the new entry and require no data migration.
