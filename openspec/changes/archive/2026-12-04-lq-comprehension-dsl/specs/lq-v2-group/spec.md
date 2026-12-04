# lq-v2-group Specification

## Purpose

`group…by…` clauses express grouped aggregation with continuation queries over
the group variable, matching C# scoping rules.

## ADDED Requirements

### Requirement: Group by with into continuations

The system SHALL lower `group <e> by <k> [into g]` to `groupBy` with
`key`/`items.count/sum/avg/min/max` result selectors, and support `into g`
continuations (only after `select`/`group`) that reset scope so only `g` is
visible afterwards.

#### Scenario: Headcount per department
- **WHEN** running `` lq`from u in ${users} group u by u.dept into g select { dept: g.key, n: g.count() }` ``
- **THEN** both providers return one row per department with correct counts.
