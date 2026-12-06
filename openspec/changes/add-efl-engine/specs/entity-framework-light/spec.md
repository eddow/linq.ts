# Spec Delta

## Purpose

Provides typed entity classes and request-local identity tracking over query providers, with deferred changes persisted atomically by an explicit session save.

## ADDED Requirements

### Requirement: Typed registration and sessions

The engine SHALL accept typed registration through `entityFrameworkLight(provider, { users: User })` and expose `openSession()` with corresponding typed entity sets. Registry names SHALL identify default provider resources, with explicit bindings for resources needing configuration. Each session SHALL own independent identity and pending state. Lookup SHALL use existing query methods including single and singleOrDefault with partial predicates.

#### Scenario: Session isolation
- **WHEN** two sessions query the same registered entity key
- **THEN** each receives its own tracked instance and changes in one session do not alter the other's local state.

### Requirement: Decorated persistent accessors

Entity declarations SHALL support decorated auto-accessors with `key` and `dbName` options. Multiple key accessors SHALL define a composite identity. Only mapped fields SHALL be retrieved and persisted. Runtime construction SHALL be controlled by the engine, rejecting direct construction of a declared entity class. User-defined getters, setters, and methods SHALL remain usable.

#### Scenario: Renamed field and omitted secret
- **WHEN** User maps name to display_name and omits password_hash
- **THEN** entity reads retrieve mapped fields without retrieving password_hash, and name updates write display_name only.

#### Scenario: Direct construction
- **WHEN** application code calls new on a declared entity class
- **THEN** construction fails with guidance to use its entity set's create method.

#### Scenario: User-managed relationship
- **WHEN** a relationship setter assigns a mapped foreign-key accessor
- **THEN** that foreign key becomes tracked as changed, while relationship retrieval follows the author's own synchronous or asynchronous implementation.

### Requirement: Entity-aware query results

Query execution SHALL preserve entity origin through whole-entity selections and joins. Selecting a registered range variable SHALL materialize its class through the session cache. Scalar and computed object projections SHALL retain their ordinary result shapes. Nested whole-entity selections SHALL retain entity identity, and absent left-join entities SHALL remain null.

#### Scenario: Join selecting either side
- **WHEN** LQ joins users and departments then selects u or d
- **THEN** results are cached User or Department instances respectively.

#### Scenario: Scalar and nested selections
- **WHEN** a query selects u.name, `{ name: u.name }`, or `{ user: u, department: d }`
- **THEN** results are respectively a scalar, a plain projected object, or an object containing the appropriately cached entity instances.

### Requirement: Session identity and refresh

Within a session, repeated materialization of one registration and complete primary key SHALL return the same instance. Cache hits SHALL refresh clean loaded fields while preserving dirty fields and their original baselines. Missing fields SHALL remain distinguishable from loaded undefined values. Explicit reload SHALL discard local field edits and refresh the entity from its read source.

#### Scenario: Dirty field survives repeated retrieval
- **WHEN** name is locally changed and another query returns the same entity with a new clean department value
- **THEN** the instance identity and local name remain, while the clean department value refreshes.

#### Scenario: Projection without identity
- **WHEN** a computed projection omits entity keys
- **THEN** it remains a projection and does not create a tracked entity.

### Requirement: Creation and field tracking

Entity sets SHALL expose create(values), returning a session-owned entity pending insertion. Persistent accessor assignments SHALL track changed values against original snapshots and clear dirty state when reverted. Generated keys SHALL be supported where the provider can return them reliably. Unsupported generated-key retrieval SHALL fail before mutation. Loaded keys SHALL be immutable.

#### Scenario: Create then save
- **WHEN** create({ name: 'Ada' }) is saved successfully with a provider-generated key
- **THEN** the same instance receives its key and becomes a clean cached entity after commit.

#### Scenario: Revert assignment
- **WHEN** a field is assigned a new value then restored to its original value
- **THEN** saving issues no update for that field.

### Requirement: Deferred deletion

Tracked entities SHALL expose delete(), and entity sets SHALL expose remove(partialMatch) to queue deletions without loading matching entities. Empty or undefined-only removal matches SHALL be rejected. Deleting a newly created unsaved entity SHALL cancel its insertion. Successful deletion SHALL reconcile cached identities and prevent subsequent saving of deleted instances.

#### Scenario: Unloaded deletion
- **WHEN** remove({ id: 42 }) is called before saveChanges
- **THEN** the call performs no retrieval or mutation and saving executes the matching delete atomically with other pending writes.

#### Scenario: Cancel new entity
- **WHEN** a newly created entity is deleted before saving
- **THEN** saving inserts no row for it.

### Requirement: View entity mapping

The engine SHALL support entity declarations over query/view read sources. Such sets SHALL be read-only by default and SHALL require explicit writable-target and key mappings to persist changes. Read sources SHALL include complete identity fields. Computed or unavailable write fields SHALL be rejected when mapped as writable.

#### Scenario: Read-only view
- **WHEN** a session queries a view declaration without a write mapping
- **THEN** results use session identity tracking and create/remove/delete or persistent field edits reject.

#### Scenario: Writable view projection
- **WHEN** an explicitly mapped view entity changes a writable field
- **THEN** saving updates only its mapped base-target field using its mapped key.

### Requirement: Atomic save lifecycle

SaveChanges SHALL flush all pending changes in one provider-owned atomic batch and accept new tracking baselines only after successful commit. A rolled-back save SHALL retain pending edits and identities for correction and retry. Concurrent saves and mutation during saving SHALL reject. Providers lacking required atomic scope or result capabilities SHALL reject before mutation.

#### Scenario: Later command fails
- **WHEN** saving writes two entity sets and the second command fails
- **THEN** neither change persists and the session retains both pending changes.

#### Scenario: Several saves
- **WHEN** a session saves successfully, edits again, and saves again
- **THEN** each save persists its own pending batch and establishes a new baseline.

### Requirement: Explicit request lifetime

Dispose SHALL discard pending state and release the session cache, and SHALL reject subsequent session operations and tracked mutations. Request code SHALL choose whether to save. Queries SHALL evaluate persisted data, resolving returned identities to local instances without automatically flushing edits or merging unsaved creations into query results.

#### Scenario: Failed request
- **WHEN** a request creates or edits entities and disposes without saving
- **THEN** storage is unchanged and later sessions observe persisted data.

#### Scenario: Pending query behavior
- **WHEN** an unsaved entity is created and a query executes
- **THEN** the query reads persisted rows and does not automatically include the new entity.

### Requirement: EFL documentation

Docs-site SHALL describe registration, decorators, mappings, query provenance, caching/refresh, creation/deletion, view permissions, provider capabilities, and request lifecycle. It SHALL show awaiting save before response delivery and disposal on all exits, and explain user-managed relationships and persisted-query semantics.

#### Scenario: Request integration example
- **WHEN** a reader follows the documented request example
- **THEN** successful processing awaits saveChanges before responding and failures dispose pending work without saving.
