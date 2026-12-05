# Spec Delta: `query-set-operations` — iterable other-sides

## Purpose

Set-combinator delta for the `mem-iterable-roots` change.

## MODIFIED Requirements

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
