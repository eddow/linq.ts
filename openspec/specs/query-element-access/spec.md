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
