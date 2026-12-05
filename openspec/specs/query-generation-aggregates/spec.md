# query-generation-aggregates Specification

## Purpose

Sequence generation and folding aggregates completing the Enumerable aggregate surface.

## Requirements

### Requirement: Generation operators
The system SHALL provide `range(start, count)`, `repeat(value, count)`, `empty()` as re-iterable lazy query roots on the in-memory provider, each yielding a fresh iterator per pull with no upfront allocation.

On the Knex provider the SAME operators SHALL lower to single DB-side statements with no client-side row array: `range` via a recursive CTE (`WITH RECURSIVE __r AS (SELECT ? AS value UNION ALL SELECT ...) SELECT value FROM __r`), `repeat` by selecting the bound literal once per row of the same counter, `empty` via a `WHERE 1 = 0` base. Paging composes in the same statement (`LIMIT`/`OFFSET`).

#### Scenario: Paged range
- **WHEN** running `range(1, 10).skip(2).take(3).toArray()`
- **THEN** both providers return `[3, 4, 5]` with at most one statement on Knex (recursive CTE or in-memory expansion documented per dialect).

#### Scenario: Generation roots emit DB-side SQL on Knex
- **WHEN** running `provider.range(1, 10).skip(2).take(3).toArray()`, `provider.repeat('x', 2).toArray()`, `provider.empty().toArray()`
- **THEN** each executes exactly one statement; the range statement contains `WITH RECURSIVE`, `UNION ALL` and `LIMIT`; repeat contains `WITH RECURSIVE`; empty contains `1 = 0`.

### Requirement: Fold and keyed aggregates
The system SHALL provide `aggregate(seed, func, resultSel?)`, `aggregateBy(keySel, seed, func)`, `longCount(pred?)`, parameterless `sum/avg/min/max` over numeric sequences, and `minBy/maxBy(keySel)`.

#### Scenario: Fold and minBy
- **WHEN** running `aggregate(0, (a, u) => a + u.age)` and `minBy(u => u.age)` over users
- **THEN** both providers return the total and the youngest user; Knex lowers `minBy/maxBy` to ordered `LIMIT 1` and `aggregate` to `SUM`-equivalent or documented client fallback.
