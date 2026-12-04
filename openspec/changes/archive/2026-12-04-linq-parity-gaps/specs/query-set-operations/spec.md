# query-set-operations Specification (delta)

## ADDED Requirements

### Requirement: Optional key comparer on keyed set ops and groupBy
The system SHALL accept an optional `comparer?: (a: Key, b: Key) => boolean` on `distinctBy/unionBy/intersectBy/exceptBy` and `groupBy/aggregateBy`; Array uses it for key equality instead of `stableKey`, Knex rejects non-column keys as today and rejects `comparer` with an explicit unsupported error.

#### Scenario: Case-insensitive distinctBy
- **WHEN** running `from(names).distinctBy(n => n, (a,b) => a.toLowerCase() === b.toLowerCase())`
- **THEN** Array keeps the first row per case-folded key; Knex throws `comparer is not supported on Knex: materialize with toArray() first`.

#### Scenario: Default comparer unchanged
- **WHEN** running existing `unionBy/intersectBy/exceptBy/distinctBy` without a comparer
- **THEN** behavior is identical to today (`stableKey` equality; Knex single-statement path intact).
