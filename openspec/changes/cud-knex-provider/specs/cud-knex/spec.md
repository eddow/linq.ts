# Spec Delta: cud-knex

## ADDED Requirements

### Requirement: Writable Knex root

The Knex provider SHALL expose a root implementing `WriteTarget<Entry>` with `owner` equal to its CUD executor and a handle identifying its table and connection. Derived queries SHALL be ordinary `QuerySource` values.

#### Scenario: Ownership
- **WHEN** an executor receives a target owned by another CUD executor
- **THEN** `ACud` rejects the command before issuing a write.

### Requirement: SQL command execution

The provider SHALL execute `insert`, `update`, `delete`, and `upsert` through `doExecute`. `execute` SHALL return an affected count. `executeReturning` SHALL return affected rows, with insert and update post-images and delete pre-images. Unsupported dialects SHALL reject row-returning requests before mutation unless correct transactional emulation exists.

#### Scenario: Count and rows
- **WHEN** a command updates three sqlite rows
- **THEN** `execute` returns `3` and an equivalent `executeReturning` call returns the three updated rows.

### Requirement: Match and patch translation

Partial matches SHALL omit undefined fields, use SQL IS NULL for null, and parameterize other values. Predicate matches SHALL use the existing Knex query predicate compiler. Function patches SHALL compute a partial update from each matched current row. A provider SHALL reject unsupported expressions or rows it cannot safely identify before mutation.

#### Scenario: Computed update
- **WHEN** `match` is `child => child.age > 10` and `patch` is `child => ({ gifts: child.gifts + 1 })`
- **THEN** each matching row is updated once within the selected connection or transaction.

### Requirement: Cardinality and upsert

The provider SHALL reject update or delete with `expected: 'one'` when zero or multiple rows match before writing. Empty update/delete partial matches SHALL follow `assertWriteAllowed`. Upsert SHALL use the explicit `insert` row on a miss and `patch` on a hit.

#### Scenario: Upsert miss
- **WHEN** no row matches `{ id: 9 }` and the command supplies `insert: { id: 9, name: 'n' }`
- **THEN** the supplied row is inserted and the affected count is one.

### Requirement: Knex transactions

`beginTransaction()` SHALL return a `Transaction` sharing the parent CUD owner and using a Knex transaction for its writes. Commit SHALL persist writes, rollback SHALL discard them, and a completed transaction SHALL reject further commands.

#### Scenario: Rollback
- **WHEN** a transaction inserts a row then rolls back
- **THEN** the table retains its prior contents.
