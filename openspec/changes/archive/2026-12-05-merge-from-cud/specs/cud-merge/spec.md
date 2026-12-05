# Spec Delta: cud-merge

## Purpose

Allows a query's rows to drive matched updates and unmatched inserts against a writable source through one CUD command.

## ADDED Requirements

### Requirement: Source-driven merge command

The CUD contract SHALL accept a `mergeFrom` command with a query source, a target-to-source match, and at least one of `whenMatched` or `whenNotMatched`. The action functions SHALL be typed to their respective target and source entries.

#### Scenario: Update only
- **WHEN** only `whenMatched` is supplied and a source row matches one target row
- **THEN** the target is patched and unmatched source rows are ignored.

#### Scenario: Insert only
- **WHEN** only `whenNotMatched` is supplied
- **THEN** unmatched source rows are inserted and matched source rows are ignored.

#### Scenario: Both actions
- **WHEN** both actions are supplied
- **THEN** matched rows are patched and unmatched source rows are inserted.

### Requirement: Match cardinality and atomicity

A merge SHALL reject a source row matching multiple targets or a target row matching multiple source rows before changing the target. Failure while reading, matching, or computing actions SHALL leave a memory target unchanged.

#### Scenario: Duplicate matches
- **WHEN** two source rows match the same target row
- **THEN** the command rejects without changing the target.

#### Scenario: Action throws
- **WHEN** an action throws after another action has been computed
- **THEN** a memory target retains its prior contents.

### Requirement: Merge results and transactions

`execute` SHALL return the number of updated plus inserted rows. `executeReturning` SHALL return independent post-write snapshots of those rows. A memory transaction SHALL stage merge changes and expose them through its staged query view until commit or rollback.

#### Scenario: Returning changed rows
- **WHEN** one source row updates a target and another inserts a target
- **THEN** `execute` reports two and `executeReturning` on an equivalent command returns both resulting rows.

#### Scenario: Merge inside a transaction
- **WHEN** a merge runs in a memory transaction and the transaction rolls back
- **THEN** the backing collection retains its prior contents.

### Requirement: Source query evaluation

The memory provider SHALL inspect the source owner and evaluate an enumerable merge source once before mutating the target. A source query reading the same target SHALL observe the target's pre-merge state.

#### Scenario: Self-source
- **WHEN** a merge source queries its target
- **THEN** matches and actions use a stable pre-merge source result.
