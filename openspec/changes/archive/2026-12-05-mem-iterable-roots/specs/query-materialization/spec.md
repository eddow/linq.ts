# Spec Delta: `query-materialization` — iterable from roots

## Purpose

Materialization delta for the `mem-iterable-roots` change.

## MODIFIED Requirements

### Requirement: ToArray materialization

The system SHALL provide `toArray()` returning all rows of the composed query as a Promise resolving to an array, preserving provider order, for array, Set, and generator roots on the in-memory provider.

#### Scenario: Full materialization

- **WHEN** running `from(users).where(u => u.age > 25).select(u => ({ name: u.name, age: u.age })).toArray()`
- **THEN** both providers resolve `[{ name: 'Bob', age: 30 }, { name: 'David', age: 35 }]`.

#### Scenario: Set root materialization

- **WHEN** running `from(new Set(users)).where(u => u.age > 25).select(u => u.name).toArray()`
- **THEN** the in-memory provider resolves the same rows as the array root.
