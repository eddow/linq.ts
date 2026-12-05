# query-set-operations Specification

## Purpose

Set combinators, order-sensitive windows and indexed projections with identical in-memory and SQL semantics.

## Requirements

### Requirement: Concatenation and set combinators
The system SHALL provide `concat(other)`, `union/intersect/except(other)` (value-equality dedup) and `unionBy/intersectBy/exceptBy(other, keySel)` plus `distinctBy(keySel)`, where each `other` accepts `SyncQuerySource<Entry> | Iterable<Entry>` (string excluded) on the in-memory provider.

#### Scenario: Union dedups across sources
- **WHEN** running `select(dept).union(select(dept))` over users
- **THEN** each department appears once on both providers; Knex emits `UNION` (not `UNION ALL` + client dedup).

#### Scenario: ExceptBy keyed difference
- **WHEN** running `users.exceptBy(managers, u => u.managerId)` style keyed difference
- **THEN** both providers return rows whose key is absent from the inner side.

#### Scenario: Set and generator other-sides
- **WHEN** running `from(users).union(new Set(more))`, `.intersect(genOf(more))`, `.except(new Set(more))` and the `By` variants
- **THEN** results equal the array-`other` results; on the in-memory provider a `has`-bearing inner side is probed instead of scanned.

### Requirement: Order-sensitive windows and reversal
The system SHALL provide `reverse()`, `append/prepend(x)`, `skipWhile/takeWhile(pred)`, `skipLast/takeLast(n)`, `chunk(n)`, `zip(other, sel)` and indexed `where((x,i)=>...)` / `select((x,i)=>...)`.

#### Scenario: Conditional window
- **WHEN** running `orderBy(age).skipWhile(u => u.age < 30).takeWhile(u => u.age < 40)`
- **THEN** both providers return the same contiguous window; Knex documents the multi-statement or window-function strategy when a single SELECT cannot express the predicate-dependent bound.

#### Scenario: Indexed projection
- **WHEN** running `orderBy(age).select((u, i) => ({ rank: i, name: u.name }))`
- **THEN** Array numbers rows in order and Knex either numbers via `ROW_NUMBER()` or rejects with an explicit unsupported message.

### Requirement: Optional key comparer on keyed set ops and groupBy
The system SHALL accept an optional `comparer?: (a: Key, b: Key) => boolean` on `distinctBy/unionBy/intersectBy/exceptBy` and `groupBy/aggregateBy`; Array uses it for key equality instead of `stableKey`, Knex rejects non-column keys as today and rejects `comparer` with an explicit unsupported error.

#### Scenario: Case-insensitive distinctBy
- **WHEN** running `from(names).distinctBy(n => n, (a,b) => a.toLowerCase() === b.toLowerCase())`
- **THEN** Array keeps the first row per case-folded key; Knex throws `comparer is not supported on Knex: materialize with toArray() first`.

#### Scenario: Default comparer unchanged
- **WHEN** running existing `unionBy/intersectBy/exceptBy/distinctBy` without a comparer
- **THEN** behavior is identical to today (`stableKey` equality; Knex single-statement path intact).
