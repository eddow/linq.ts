# cud-array Specification

## Purpose

Provides in-memory queries and writes over arrays and sets, with staged transactions for object entries.

## Requirements

### Requirement: Writable memory root

The memory provider SHALL expose `MemCrudSource<Entry>` as a root implementing `WriteTarget<Entry, MemHandle>` with `owner` equal to its `CUD<MemHandle>` executor and a handle to the live backing `Entry[] | Set<Entry>`. Derived queries SHALL be ordinary `QuerySource` values. `MemCrudSource` SHALL inherit query behavior from `MemQuerySource`.

#### Scenario: Ownership
- **WHEN** an executor receives a target owned by another memory executor
- **THEN** `ACud` rejects the command before changing either backing collection.

#### Scenario: Set backing store
- **WHEN** a writable root wraps a `Set<Entry>` and receives insert, update, and delete commands
- **THEN** the same Set reflects those writes and ordinary queries enumerate its current rows.

### Requirement: Memory command execution

`MemCrudProvider` SHALL implement `QueryProvider` and `TransactionalCUD`. It SHALL allow querying primitive entries through `from()` and creating writable roots for object entries through `table()`. The provider SHALL execute `insert`, `update`, `delete`, and `upsert` commands through `doExecute`. `execute` SHALL return the affected count. `executeReturning` SHALL return independent row snapshots. Insert and update return resulting rows; delete returns removed rows.

#### Scenario: Update from current value
- **WHEN** `match` is `child => child.age > 10` and `patch` is `child => ({ gifts: child.gifts + 1 })`
- **THEN** each matching child's gifts increase once and `executeReturning` returns the updated snapshots.

#### Scenario: Upsert miss
- **WHEN** no row matches `{ id: 9 }` and the command supplies `insert: { id: 9, name: 'n' }`
- **THEN** the supplied insert row is appended and the affected count is one.

### Requirement: Match and cardinality semantics

Partial matches SHALL ignore undefined fields, match null values, and compare other fields using the provider's existing equality semantics. Predicate matches SHALL run per row. `assertWriteAllowed` SHALL reject update or delete partial matches with no defined fields unless `allowFullTable` is true. `expected: 'one'` SHALL reject zero or multiple matches before any mutation.
Predicate and patch callbacks SHALL receive row snapshots so mutation of a callback argument cannot change stored rows.

#### Scenario: Ambiguous update
- **WHEN** an update with `expected: 'one'` matches three rows
- **THEN** it rejects and the backing collection is unchanged.

### Requirement: Memory transactions

`beginTransaction()` SHALL return a `Transaction` whose `owner` equals the parent executor's owner. Writes SHALL be staged until commit and discarded on rollback for both array and set backing stores. The memory transaction SHALL provide `query(target)` over its staged view. A completed transaction SHALL reject further queries and writes.

#### Scenario: Rollback
- **WHEN** a transaction inserts a row and rolls back
- **THEN** the backing collection retains its prior contents.

#### Scenario: Read staged rows
- **WHEN** a transaction inserts a row and queries the target before commit
- **THEN** `transaction.query(target)` includes that row while queries on the original target retain the committed view.
