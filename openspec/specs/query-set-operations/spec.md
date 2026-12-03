# query-set-operations Specification

## Purpose

Set combinators, order-sensitive windows and indexed projections with identical in-memory and SQL semantics.

## Requirements

### Requirement: Concatenation and set combinators
The system SHALL provide `concat(other)`, `union/intersect/except(other)` (value-equality dedup) and `unionBy/intersectBy/exceptBy(other, keySel)` plus `distinctBy(keySel)`.

#### Scenario: Union dedups across sources
- **WHEN** running `select(dept).union(select(dept))` over users
- **THEN** each department appears once on both providers; Knex emits `UNION` (not `UNION ALL` + client dedup).

#### Scenario: ExceptBy keyed difference
- **WHEN** running `users.exceptBy(managers, u => u.managerId)` style keyed difference
- **THEN** both providers return rows whose key is absent from the inner side.

### Requirement: Order-sensitive windows and reversal
The system SHALL provide `reverse()`, `append/prepend(x)`, `skipWhile/takeWhile(pred)`, `skipLast/takeLast(n)`, `chunk(n)`, `zip(other, sel)` and indexed `where((x,i)=>...)` / `select((x,i)=>...)`.

#### Scenario: Conditional window
- **WHEN** running `orderBy(age).skipWhile(u => u.age < 30).takeWhile(u => u.age < 40)`
- **THEN** both providers return the same contiguous window; Knex documents the multi-statement or window-function strategy when a single SELECT cannot express the predicate-dependent bound.

#### Scenario: Indexed projection
- **WHEN** running `orderBy(age).select((u, i) => ({ rank: i, name: u.name }))`
- **THEN** Array numbers rows in order and Knex either numbers via `ROW_NUMBER()` or rejects with an explicit unsupported message.
