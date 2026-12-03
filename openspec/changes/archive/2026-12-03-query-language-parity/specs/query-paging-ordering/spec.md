# Spec Delta: query-paging-ordering

## Purpose

Paginated, deduplicated, deterministically ordered queries that behave identically in memory and in SQL.

## ADDED Requirements

### Requirement: Skip/take pagination
`skip(n).take(m)` returns the deterministic window over the ordered (or insertion-ordered) source.

#### Scenario: Second page
- **WHEN** running `orderBy(age).skip(1).take(2)` over 4 users
- **THEN** both providers return the same 2 rows and Knex emits `LIMIT 2 OFFSET 1`.

### Requirement: Distinct projection
`distinct()` deduplicates rows by value equality (Array) / `SELECT DISTINCT` (Knex).

#### Scenario: Unique departments
- **WHEN** selecting `department` then `distinct()`
- **THEN** each department appears once in the same set on both providers.

### Requirement: Multi-key ordering
Chained `orderBy().thenBy()` (and descending variants) orders by successive keys stably.

#### Scenario: Department then age
- **WHEN** running `orderBy(department).thenBy(age)`
- **THEN** rows group by department with ascending age inside each group on both providers.
