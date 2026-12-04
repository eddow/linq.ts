# query-paging-ordering Specification

## Purpose

Paginated, deduplicated, deterministically ordered queries that behave identically in memory and in SQL.

## Requirements

### Requirement: Skip/take pagination
The system SHALL return the deterministic window `skip(n).take(m)` over the ordered (or insertion-ordered) source.

#### Scenario: Second page
- **WHEN** running `orderBy(age).skip(1).take(2)` over 4 users
- **THEN** both providers return the same 2 rows and Knex emits `LIMIT 2 OFFSET 1`.

### Requirement: Distinct projection
The system SHALL deduplicate rows via `distinct()` by value equality (Array) / `SELECT DISTINCT` (Knex).

#### Scenario: Unique departments
- **WHEN** selecting `department` then `distinct()`
- **THEN** each department appears once in the same set on both providers.

### Requirement: Multi-key ordering
The system SHALL order by successive keys stably for chained `orderBy().thenBy()` (and descending variants).

#### Scenario: Department then age
- **WHEN** running `orderBy(department).thenBy(age)`
- **THEN** rows group by department with ascending age inside each group on both providers.

### Requirement: Single-key ordering
The system SHALL order rows via `orderBy(selector)` ascending and `orderByDescending(selector)` descending, composable with `where`/`select`.

#### Scenario: Order by age ascending and descending
- **WHEN** running `from(users).orderBy(u => u.age).toArray()` and `from(users).orderByDescending(u => u.age).toArray()` over 4 users
- **THEN** both providers return Charlie,Alice,Bob,David and David,Bob,Alice,Charlie respectively.

#### Scenario: Order by transformed key composed with filter and projection
- **WHEN** running `from(users).where(u => u.age > 20).orderBy(u => u.name).select(u => ({ name: u.name, age: u.age })).toArray()`
- **THEN** both providers return Alice, Bob, David in name order with projected shape.

### Requirement: Natural-order helpers
The system SHALL provide `order()` (ascending) and `orderDescending()` (descending) with no selector, equivalent to `orderBy(x => x)` / `orderByDescending(x => x)` over the element itself.

#### Scenario: Numbers and strings sort naturally
- **WHEN** running `from([3,1,2]).order().toArray()` and `from(['b','a']).orderDescending().toArray()`
- **THEN** results are `[1,2,3]` and `['b','a']` on both providers; Knex orders by the selected scalar.

#### Scenario: ThenBy still chains after natural order
- **WHEN** running `from(users).order().thenBy(u => u.id)` (elements are objects — orders by element identity is provider-defined)
- **THEN** Array and Knex either order by the natural element form or reject with an explicit unsupported message; documented in design.
