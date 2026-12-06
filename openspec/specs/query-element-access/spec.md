# query-element-access Specification

## Purpose

Element accessors with C# cardinality semantics that short-circuit identically in memory and in SQL.

## Requirements

### Requirement: First family with predicate overloads
The system SHALL provide `first(pred?)`, `firstOrDefault(pred?, dft?)` where `first` throws on empty and `firstOrDefault` returns `dft ?? null`. Predicate overloads filter before picking.

#### Scenario: First with predicate over ordered window
- **WHEN** running `orderBy(age).first(u => u.age > 28)` over 4 users
- **THEN** Array returns the first match without scanning the tail and Knex emits one `SELECT ... WHERE ... ORDER BY ... LIMIT 1`.

#### Scenario: Empty first throws, firstOrDefault returns default
- **WHEN** running `where(age > 100).first()` vs `where(age > 100).firstOrDefault(fallback)`
- **THEN** the former throws `InvalidOperationException`-equivalent and the latter returns the fallback on both providers.

### Requirement: Single family cardinality enforcement
The system SHALL provide `single(pred?)`, `singleOrDefault(pred?, dft?)` that throw when more than one element matches.

#### Scenario: Duplicate single throws
- **WHEN** running `where(dept === 'HR').single()` over two HR users
- **THEN** both providers throw and execute at most a `LIMIT 2` probe (Knex) / two-element scan (Array).

### Requirement: Last and ElementAt families
The system SHALL provide `last(pred?)`, `lastOrDefault(pred?, dft?)`, `elementAt(i)`, `elementAtOrDefault(i, dft?)` with C# index/empty semantics (`elementAt` throws out of range, `OrDefault` returns default).

#### Scenario: Last over ordered sequence
- **WHEN** running `orderBy(age).last()` over 4 users
- **THEN** both providers return the oldest user; Knex uses reversed ordering + `LIMIT 1` in a single statement.

#### Scenario: ElementAt bounds
- **WHEN** running `orderBy(age).elementAt(1)` vs `elementAt(99)` vs `elementAtOrDefault(99, fallback)`
- **THEN** results are second row / throw / fallback respectively on both providers.

### Requirement: Partial predicates for element access
First, single, last, and their OrDefault variants SHALL accept partial-object predicates using the shared read matching contract on all three providers and synchronous sources. Existing ordering, window, cardinality, and default/error behavior SHALL be preserved. Objects in the predicate position SHALL be applied as filters, with fallback values supplied in the existing default argument position.

#### Scenario: All element families
- **WHEN** an ordered source contains multiple matching rows and first, single, and last receive the same partial object
- **THEN** first and last return the respective matching rows and single rejects multiple matches on every provider.

#### Scenario: Missing match defaults
- **WHEN** firstOrDefault, singleOrDefault, or lastOrDefault receives a partial object matching no rows and a second fallback argument
- **THEN** each returns that fallback, and without the fallback returns null.

#### Scenario: Omitted predicate
- **WHEN** an OrDefault method receives null or undefined in its predicate position
- **THEN** it retains its existing unfiltered default behavior.

#### Scenario: Shared and fallback execution
- **WHEN** partial predicates are used on synchronous grouped sequences or supported provider client-evaluated paths
- **THEN** the predicate is forwarded and evaluated with the same matching and cardinality rules.
