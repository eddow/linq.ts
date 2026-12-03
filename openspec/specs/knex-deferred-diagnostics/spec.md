# knex-deferred-diagnostics Specification

## Purpose

Inspectable deferred plans so statement budgets are asserted without hitting the database.

## Requirements

### Requirement: Plan inspection without execution
The system SHALL provide `toSQL()` returning `{ sql, bindings }` and `toQueryPlan()` returning the statement list for the composed query, executing nothing.

#### Scenario: Paged query plan
- **WHEN** calling `toSQL()` on `orderBy(age).skip(1).take(2)`
- **THEN** the plan shows one statement containing `LIMIT 2 OFFSET 1` with bound parameters and `executedQueries` stays empty.

### Requirement: Documented statement budgets
The system SHALL document per-operator statement counts (1 for where/select/order/skip/take/distinct/join/groupBy/aggregates; 1–2 for sequenceEqual/single-probe) and tests SHALL assert them.

#### Scenario: Budget regression
- **WHEN** a change adds a second statement to a budgeted single-statement operator
- **THEN** the parity test fails naming the operator and the expected budget.
