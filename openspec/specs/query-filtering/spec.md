# query-filtering Specification

## Purpose

Predicate filtering over collections and tables with identical local and remote row semantics.

## Requirements

### Requirement: Single and chained where filtering
The system SHALL provide `where(predicate)` returning rows satisfying the predicate; chained `where()` calls compose conjunctively in order.

#### Scenario: Filter by age
- **WHEN** running `from(users).where(u => u.age > 25).toArray()` over 4 users
- **THEN** both providers return Bob and David only.

#### Scenario: Chained predicates compose
- **WHEN** running `from(users).where(u => u.age > 20).where(u => u.name.startsWith('A')).toArray()`
- **THEN** both providers return Alice only, and Knex emits one statement with conjoined conditions.

### Requirement: Empty source handling
The system SHALL return an empty array when the source is empty regardless of predicates.

#### Scenario: Empty array source
- **WHEN** running `from([]).where(() => true).toArray()`
- **THEN** the result is `[]` on both providers.
