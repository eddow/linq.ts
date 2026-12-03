# query-selectmany-groupjoin Specification

## Purpose

One-to-many flattening and hierarchical joins so nested collections compose across providers.

## Requirements

### Requirement: SelectMany flattening
The system SHALL provide `selectMany(sel)` where `sel` returns an inner sequence per outer element, flattened in outer-then-inner order.

#### Scenario: Flatten departments per user
- **WHEN** running `selectMany(u => u.tags)` style flattening over nested arrays
- **THEN** Array flattens lazily and Knex lowers to a lateral/JSON-each expansion or rejects nested in-memory collections with an explicit message.

### Requirement: GroupJoin hierarchical join
The system SHALL provide `groupJoin(inner, outerKey, innerKey, (o, group) => result)` where `group` is a composable subquery of matches (possibly empty), distinct from flat `join`.

#### Scenario: Users with their orders grouped
- **WHEN** group-joining users to orders on userId and projecting `(u, g) => ({ user: u.name, n: g.count() })`
- **THEN** unmatched users appear with `n === 0` on both providers; Knex emits one `LEFT JOIN + GROUP BY` statement.
