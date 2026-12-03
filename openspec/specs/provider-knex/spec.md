# provider-knex Specification

## Purpose

How LINQ queries become parameterized SQL on Knex, including known dialect boundaries.

## Requirements

### Requirement: Translation pipeline with parameterized SQL
The system SHALL parse lambdas to `DbValue` trees and lower them via `toKnexWhere/toKnexSelect/toKnexOrderChain/toKnexJoin/toKnexGroupBy`, emitting `??` identifiers and `?` value bindings, never interpolated values.

#### Scenario: Filtered sum leaves no object placeholder
- **WHEN** running `from('users').where(u => u.department === 'HR').sum(u => u.salary)`
- **THEN** the SQL contains no `[object Object]` and the result equals the Array provider.

### Requirement: Boolean marker round-trip
The system SHALL encode projected booleans as `CASE WHEN <cond> THEN <true-marker> ELSE <false-marker> END` with PUA markers and decode them in post-processing, since SQL has no portable boolean literal.

#### Scenario: Boolean projection
- **WHEN** selecting `(u) => ({ flag: u.age >= 18 })`
- **THEN** sqlite rows decode to `true/false` booleans matching the Array provider.

### Requirement: Corrected limitations and dialect support
The system SHALL support expression group keys (doc limitation "single column names only" is STALE and superseded by groupby-subqueries expression keys), sqlite-first with pg/mysql/mssql/oracle best-effort, and reject unsupported composition (filtered/ordered/in-memory join inners, deeply nested key-derived expressions) with explicit errors.

#### Scenario: Stale limitation retired
- **WHEN** grouping by `Math.floor(age / 10) * 10` on Knex
- **THEN** it succeeds via `GROUP BY` expression (proving the old docs limitation wrong) and parity tests assert bucket equality.
