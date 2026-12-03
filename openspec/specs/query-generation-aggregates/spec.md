# query-generation-aggregates Specification

## Purpose

Sequence generation and folding aggregates completing the Enumerable aggregate surface.

## Requirements

### Requirement: Generation operators
The system SHALL provide `range(start, count)`, `repeat(value, count)`, `empty()` as query roots on the provider / `from` namespace.

#### Scenario: Paged range
- **WHEN** running `range(1, 10).skip(2).take(3).toArray()`
- **THEN** both providers return `[3, 4, 5]` with at most one statement on Knex (recursive CTE or in-memory expansion documented per dialect).

### Requirement: Fold and keyed aggregates
The system SHALL provide `aggregate(seed, func, resultSel?)`, `aggregateBy(keySel, seed, func)`, `longCount(pred?)`, parameterless `sum/avg/min/max` over numeric sequences, and `minBy/maxBy(keySel)`.

#### Scenario: Fold and minBy
- **WHEN** running `aggregate(0, (a, u) => a + u.age)` and `minBy(u => u.age)` over users
- **THEN** both providers return the total and the youngest user; Knex lowers `minBy/maxBy` to ordered `LIMIT 1` and `aggregate` to `SUM`-equivalent or documented client fallback.
