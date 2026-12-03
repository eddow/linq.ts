# Spec Delta: groupby-subqueries

## Purpose

Grouped queries whose result selectors compute over the `key` and the `items` subquery, including filtered aggregates.

## ADDED Requirements

### Requirement: Grouped aggregates over items
Result selectors may reference `key` fields and call `items.count/sum/avg/min/max` (with optional inner `where`).

#### Scenario: HR headcount and payroll
- **WHEN** grouping users by `department` selecting `{ department: key, n: items.count(), pay: items.sum(x => x.salary) }`
- **THEN** both providers return one row per department with correct aggregates.

### Requirement: Expression group keys
Group keys may be column refs or scalar expressions (e.g. decade bucket).

#### Scenario: Age-decade buckets
- **WHEN** grouping by `Math.floor(age / 10) * 10`
- **THEN** Array and Knex return the same buckets (Knex via equivalent SQL expression).
