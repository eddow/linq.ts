# Spec Delta: cud-array

## ADDED Requirements

### Requirement: Writable Array root

The Array provider SHALL expose a root implementing `WriteTarget<Entry>` with `owner` equal to its `CUD` executor and an opaque handle to the live backing array. Derived queries SHALL be ordinary `QuerySource` values.

#### Scenario: Ownership
- **WHEN** an executor receives a target owned by another Array executor
- **THEN** `ACud` rejects the command before changing either array.

### Requirement: Array command execution

The provider SHALL execute `insert`, `update`, `delete`, and `upsert` commands through `doExecute`. `execute` SHALL return the affected count. `executeReturning` SHALL return independent row snapshots. Insert and update return resulting rows; delete returns removed rows.

#### Scenario: Update from current value
- **WHEN** `match` is `child => child.age > 10` and `patch` is `child => ({ gifts: child.gifts + 1 })`
- **THEN** each matching child's gifts increase once and `executeReturning` returns the updated snapshots.

#### Scenario: Upsert miss
- **WHEN** no row matches `{ id: 9 }` and the command supplies `insert: { id: 9, name: 'n' }`
- **THEN** the supplied insert row is appended and the affected count is one.

### Requirement: Match and cardinality semantics

Partial matches SHALL ignore undefined fields, match null values, and compare other fields using the provider's existing equality semantics. Predicate matches SHALL run per row. `assertWriteAllowed` SHALL reject update or delete partial matches with no defined fields unless `allowFullTable` is true. `expected: 'one'` SHALL reject zero or multiple matches before any mutation.

#### Scenario: Ambiguous update
- **WHEN** an update with `expected: 'one'` matches three rows
- **THEN** it rejects and the array is unchanged.

### Requirement: Array transactions

`beginTransaction()` SHALL return a `Transaction` whose `owner` equals the parent executor's owner. Writes SHALL be staged until commit and discarded on rollback. A completed transaction SHALL reject further writes.

#### Scenario: Rollback
- **WHEN** a transaction inserts a row and rolls back
- **THEN** the backing array retains its prior contents.
