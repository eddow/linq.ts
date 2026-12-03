# Spec Delta: query-joins

## Purpose

Correlated queries across two sources with identical in-memory and SQL semantics.

## ADDED Requirements

### Requirement: Inner join
`join(inner, outerKey, innerKey, (o, i) => result)` returns matched pairs projected through the result selector.

#### Scenario: Users with departments
- **WHEN** joining `users` to `departments` on `deptId`
- **THEN** only users with a matching department are returned, projected as specified, identically on both providers.

### Requirement: Left join
Left join preserves all outer rows, with `null`-extended inner fields where unmatched.

#### Scenario: Users with optional manager
- **WHEN** left-joining `users` to `users` (manager) on `managerId`
- **THEN** manager-less users still appear with `null` manager fields on both providers.
