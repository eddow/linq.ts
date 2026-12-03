# query-aggregations Specification

## Purpose

Scalar aggregates over filtered and paginated sequences with defined empty-sequence behavior.

## Requirements

### Requirement: Count with optional predicate
The system SHALL provide `count(pred?)` returning the number of rows (optionally matching the predicate) in the current window.

#### Scenario: Total and filtered count
- **WHEN** running `from(users).count()` and `from(users).count(u => u.age > 26)` over 2 users
- **THEN** results are `2` and `1` on both providers; Knex uses one `COUNT(*)` statement.

### Requirement: Sum avg min max over selectors
The system SHALL provide `sum/avg/min/max(selector)` folding the selector values; over an empty sequence `sum` returns `0` and `avg/min/max` return `0` (current Array behavior, recorded as specified pending C# throw-parity in interface-parity).

#### Scenario: Salary statistics
- **WHEN** running `sum(u => u.salary)`, `avg(u => u.age)`, `min(u => u.age)`, `max(u => u.age)` over staff
- **THEN** both providers return identical numbers; Knex selects the SQL aggregate raw over the filtered query.

#### Scenario: Aggregates respect the paginated window
- **WHEN** running `from(users).orderBy(u => u.age).skip(1).sum(u => u.age)` and `.count()`
- **THEN** Array and Knex aggregate the window rows only (Knex via subquery when skip/take set), returning `30` and `1` for the 2-user fixture.
