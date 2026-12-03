# query-materialization Specification

## Purpose

Terminal operations that materialize queries to rows, single rows, or fallback values.

## Requirements

### Requirement: ToArray materialization
The system SHALL provide `toArray()` returning all rows of the composed query as a Promise resolving to an array, preserving provider order.

#### Scenario: Full materialization
- **WHEN** running `from(users).where(u => u.age > 25).select(u => ({ name: u.name, age: u.age })).toArray()`
- **THEN** both providers resolve `[{ name: 'Bob', age: 30 }, { name: 'David', age: 35 }]`.

### Requirement: First singleton
The system SHALL provide `first()` returning the first row of the composed query or `null` when empty.

#### Scenario: First match and empty first
- **WHEN** running `from(users).where(u => u.age > 30).first()` and `from(users).where(u => u.age > 100).first()`
- **THEN** results are the David row and `null` respectively on both providers; Knex uses a single `LIMIT 1` statement for the empty case.

### Requirement: DefaultIfEmpty fallback
The system SHALL provide `defaultIfEmpty(dft)` returning the first row or `dft` when the query is empty.

#### Scenario: Fallback for empty query
- **WHEN** running `from(users).where(u => u.age > 100).defaultIfEmpty(fallbackUser)`
- **THEN** both providers return `fallbackUser` unchanged.
