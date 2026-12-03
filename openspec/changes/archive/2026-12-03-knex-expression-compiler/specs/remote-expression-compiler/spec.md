# Spec Delta: remote-expression-compiler

## Purpose

Total, parameterized translation of the core `DbValue` expression tree to Knex/SQL so every local expression that parses also executes remotely.

## ADDED Requirements

### Requirement: Nested predicate compilation
All `where()` predicates composed of comparison, `&&`/`||`/`!`, arithmetic sub-expressions, string predicates, null checks, and column-vs-column comparisons compile to parameterized SQL.

#### Scenario: Nested boolean and arithmetic predicate
- **WHEN** querying `where(u => u.age > 18 && (u.name.startsWith('A') || u.salary + 1000 > 60000))`
- **THEN** the provider emits bound parameters (no string interpolation of values) and returns the same rows as the Array provider.

### Requirement: Expression projection compilation
`select()` projections over columns, arithmetic, string transforms, `??`/`?:`, and boolean CASE expressions compile to aliased select expressions.

#### Scenario: Computed projection
- **WHEN** selecting `(u) => ({ name: u.name.toUpperCase(), bonus: u.salary * 1.1, flag: u.age >= 18 })`
- **THEN** each row contains the computed `name`, `bonus`, and boolean `flag` (boolean markers round-tripped).

### Requirement: Aggregation selector compilation
`count/sum/avg/min/max` compile their lambda selector to a SQL aggregate over the filtered query.

#### Scenario: Filtered sum
- **WHEN** running `from('users').where(u => u.department === 'HR').sum(u => u.salary)`
- **THEN** the result equals the Array provider result and the test fails if the SQL contains `[object Object]`.

### Requirement: GroupBy aggregation translation
`groupBy(key, (key, items) => ({...}))` translates `items.count()/sum()/avg()/min()/max()` and key references to `GROUP BY` + aggregate selects.

#### Scenario: Department stats
- **WHEN** grouping by `department` with `count` and `avg(age)`
- **THEN** one row per department with correct aggregates matches the Array provider output.
