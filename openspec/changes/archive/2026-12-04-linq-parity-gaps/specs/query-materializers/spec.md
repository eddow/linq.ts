# query-materializers Specification

## Purpose

Terminal and grouping materializers beyond `toArray()`: dictionary/lookup/hash-set/list conversions plus type-filter helpers and the `countBy` shortcut's materialized form.

## ADDED Requirements

### Requirement: ToDictionary and ToLookup
The system SHALL provide `toDictionary(keySel, elementSel?)` returning `Promise<Map<Key, Element>>` (last-wins on duplicate keys, matching .NET `ToDictionary` throw-vs-last-wins documented choice: last-wins) and `toLookup(keySel, elementSel?)` returning `Promise<Map<Key, Element[]>>` preserving first-seen key order.

#### Scenario: Dictionary and lookup over users
- **WHEN** running `from(users).toDictionary(u => u.id)` and `from(users).toLookup(u => u.department)`
- **THEN** the dictionary maps each id to its row and the lookup maps each department to its rows, identically on both providers (Knex materializes rows first, then groups client-side).

#### Scenario: Element projection
- **WHEN** running `from(users).toDictionary(u => u.id, u => u.name)`
- **THEN** values are the projected names.

### Requirement: ToList ToHashSet Cast OfType
The system SHALL provide `toList()` (alias of `toArray`), `toHashSet()` (`Promise<Set<Entry>>` by `stableKey` value equality), `cast<Output>(fn)` (map with a cast fn), and `ofType<Output>(guard)` (filter by type-guard predicate).

#### Scenario: Set and type filter
- **WHEN** running `from([1,2,2,3]).toHashSet()` and `from(mixed).ofType((x): x is string => typeof x === 'string')`
- **THEN** results are `Set{1,2,3}` and the string-only rows; Knex supports scalars via row materialization and rejects non-translatable guards explicitly.
