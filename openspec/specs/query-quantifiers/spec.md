# query-quantifiers Specification

## Purpose

Boolean quantifiers and sequence membership checks that map to SQL EXISTS / COUNT probes.

## Requirements

### Requirement: Any and All quantifiers
The system SHALL provide `any(pred?)` (true when one match exists) and `all(pred)` (true when every element matches, vacuously true on empty), with predicate-less `any()` meaning non-empty.

#### Scenario: Existence probe
- **WHEN** running `any(u => u.age > 30)` and `all(u => u.age >= 20)` over users
- **THEN** both providers return `true`; Knex emits a single `SELECT 1 ... EXISTS/LIMIT 1` probe for `any` and a negated probe for `all`.

#### Scenario: Empty sequence vacuity
- **WHEN** running `where(age > 100).any()` vs `where(age > 100).all(() => false)`
- **THEN** results are `false` and `true` respectively on both providers with one statement each on Knex.

### Requirement: Contains and SequenceEqual
The system SHALL provide `contains(value)` (value-equality membership) and `sequenceEqual(other)` (same length and pairwise equality in order).

#### Scenario: Membership and order-sensitive equality
- **WHEN** running `select(dept).contains('HR')` and `orderBy(name).sequenceEqual(orderBy(name))`
- **THEN** both providers agree; Knex lowers `contains` to an `EXISTS` probe and `sequenceEqual` to count + mismatch check without fetching full rows when possible.

### Requirement: Partial predicates for quantifiers
Any and all SHALL accept partial-object predicates using shared read matching semantics on memory, Knex, and IndexedDB and their supported synchronous or client-evaluated paths. Any SHALL test whether a match exists. All SHALL test whether every row matches, including nullable fields. Predicate-less any SHALL retain its existing meaning.

#### Scenario: Mixed matching rows
- **WHEN** a sequence contains one Ada row and one Grace row and both quantifiers receive `{ name: 'Ada' }`
- **THEN** any returns true and all returns false on every provider.

#### Scenario: Nullable counterexample
- **WHEN** a row has a null name and all receives `{ name: 'Ada' }`
- **THEN** all returns false, including on SQL.

#### Scenario: Empty sequence and empty predicate
- **WHEN** any and all receive `{}` on an empty sequence
- **THEN** any returns false and all returns true.

#### Scenario: Nonempty empty match
- **WHEN** any and all receive an undefined-only partial object on a nonempty sequence
- **THEN** both return true.
