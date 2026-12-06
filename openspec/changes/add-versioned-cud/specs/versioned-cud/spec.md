# Spec Delta

## Purpose

Provides composable version-checked CUD execution and serializable conflicts so clients can resolve stale edits across requests using their last observed record version.

## ADDED Requirements

### Requirement: Versioned provider composition

The library SHALL expose versioned(provider, versionField = 'version') as a provider-independent CUD wrapper usable underneath direct CRUD and EFL. It SHALL preserve query behavior, writable ownership, and applicable transaction/batch capabilities. Targets confirmed to lack the configured version field SHALL retain their existing write behavior.

#### Scenario: Composition
- **WHEN** directCrud or entityFrameworkLight wraps versioned(provider)
- **THEN** writes through that engine enforce versions for versioned targets while reads retain the configured field in readable records.

#### Scenario: Unversioned target
- **WHEN** metadata confirms a target lacks the configured field
- **THEN** commands follow existing provider behavior without requiring expected versions.

### Requirement: Reliable target metadata

Version activation SHALL use provider target metadata, with explicit field/key declarations for schemaless resources. It SHALL support a custom version field and complete composite identities. Unknown metadata SHALL reject writes until resolved or declared, and SHALL NOT be inferred from sampled rows. Invalid version field types SHALL reject before mutation.

#### Scenario: Empty collection
- **WHEN** an empty memory collection or IndexedDB store declares the version field
- **THEN** its first write follows versioned behavior despite having no sample rows.

#### Scenario: SQL column discovery
- **WHEN** a table exposes the configured version column
- **THEN** the wrapper activates version checks using its metadata and validates supported numeric version representation.

### Requirement: Conditional update and delete

Updates and deletes on versioned targets SHALL require a complete single-entity identity and an expected positive safe-integer version. Updating SHALL atomically match identity and version, apply the patch, and increment the stored version once. Deleting SHALL atomically match identity and version. Missing expected versions and unsupported matches SHALL reject before mutation.

#### Scenario: Successful update
- **WHEN** id XX has version 2 and a request updates age to 34 with expected version 2
- **THEN** age becomes 34 and the stored version becomes 3.

#### Scenario: Competing writers
- **WHEN** two independent requests update the same version 2 record
- **THEN** at most one commits against that version and the other reports a conflict without overwriting it.

#### Scenario: Successful delete
- **WHEN** a delete identifies one entity and supplies its current version
- **THEN** that entity is deleted once without changing other entities.

### Requirement: Conflict and missing-record reporting

A stale conditional write SHALL reject with a typed serializable conflict containing target identity, expected version, and a detached current readable record including its version. A missing identity SHALL produce a distinct missing-record outcome. Conflict reads SHALL respect target/entity read mappings and SHALL NOT expose omitted fields. The wrapper SHALL retain no client baseline or resolution session.

#### Scenario: Version mismatch
- **WHEN** a request supplies version 2 and the stored entity has version 3
- **THEN** the conflict includes the current readable version 3 entity and the failed write changes nothing.

#### Scenario: Deleted record
- **WHEN** the identified record no longer exists
- **THEN** the error identifies a missing record with no fabricated current entity.

#### Scenario: Resolution in another request
- **WHEN** a caller resubmits its chosen patch with version 3 from a prior conflict
- **THEN** it succeeds if version 3 is current and otherwise reports the newly observed conflict.

### Requirement: Client version forwarding through EFL

Versioned EFL sets SHALL allow expectVersion(entity, version) to supply a client's last-known version explicitly for a pending write. It SHALL override the expected version used by that write without assigning the entity's managed version field. Successful commit SHALL clear the override. Loading a newer entity SHALL NOT silently replace a supplied client expectation.

#### Scenario: Backend reload sees a newer version
- **WHEN** a client sends version 2, the backend loads version 3, and expectVersion supplies 2 before saving
- **THEN** saving reports a conflict against version 2 without overwriting the version 3 record.

### Requirement: Managed version lifecycle

Inserts into versioned targets SHALL initialize versions to 1, accepting an explicitly supplied 1 and rejecting other supplied initial values. Updates SHALL reject patches assigning the managed version field. Invalid stored versions or unsafe increments SHALL reject without mutation. Count and returning variants SHALL retain their existing success result types, with returning updates including the new version.

#### Scenario: Returning update
- **WHEN** a returning update succeeds against version 2
- **THEN** its detached post-image contains version 3, while the count variant returns one.

#### Scenario: Version override
- **WHEN** a patch attempts to assign a managed version or incrementing would exceed safe integer range
- **THEN** it rejects without changing the record.

### Requirement: Explicit unsupported versioned commands

Bulk update/delete, upsert, and mergeFrom on versioned targets SHALL reject before mutation until they support expected versions for every affected entity. This restriction SHALL apply regardless of full-table opt-in or cardinality options. Insert batches SHALL remain supported atomically according to the provider's existing insertion guarantees.

#### Scenario: Bulk bypass rejected
- **WHEN** an update/delete supplies a broad predicate or a versioned target receives upsert/mergeFrom
- **THEN** it fails explicitly before any target changes, including inside another engine.

### Requirement: Transaction and batch integrity

Version enforcement SHALL remain active through transaction executors and atomic batches. Conflicts SHALL roll back the enclosing automatic transaction/save batch. Version checks SHALL protect the actual commit boundary, including memory staged transactions. Returned entity versions and EFL baselines SHALL advance only after commit. Explicit transaction callers SHALL receive a failed transaction that cannot commit preceding writes after conflict.

#### Scenario: EFL save conflict
- **WHEN** an EFL save changes two entities and the second has a stale version
- **THEN** neither change commits, the conflict is serializable, and pending session edits retain their pre-save versions.

#### Scenario: Staged memory race
- **WHEN** a staged transaction inspected version 2 but another writer committed version 3 before its commit
- **THEN** the staged transaction rejects and does not replace the newer stored entity.

### Requirement: Request-independent documentation

Docs-site SHALL explain versioned composition, target metadata, direct and EFL version supply, insert/update/delete semantics, limitations, and conflicts. A frontend round-trip example SHALL show storing a retrieved record, submitting a patch with its version, receiving a current record on conflict, and resubmitting against that record's version in a later request.

#### Scenario: Reader resolves an edit
- **WHEN** a reader follows the frontend example
- **THEN** conflict resolution works after disposal of the original request session, with the frontend retaining its original record and proposed changes.
