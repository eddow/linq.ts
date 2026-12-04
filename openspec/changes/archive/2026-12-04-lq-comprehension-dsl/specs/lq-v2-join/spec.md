# lq-v2-join Specification

## Purpose

`join…on…equals…` clauses express inner and grouped joins with C# semantics,
lowered to the existing `join`/`groupJoin` methods and their `__outer`/`__inner`
scoping.

## ADDED Requirements

### Requirement: Inner join and group join

The system SHALL lower plain `join v in ${inner} on <ok> equals <ik>` to `join`
and `join … into g` to `groupJoin`, splitting on the top-level contextual `equals`
(not a binary operator) and reusing `parseValue(scope)` plus `parseJoinResult`/
`parseGroupJoinResult` with flat-outer-column + group-aggregate projection limits.

#### Scenario: Users with departments
- **WHEN** running `` lq`from u in ${users} join d in ${depts} on u.deptId equals d.id select d.name` ``
- **THEN** rows equal `from(users).join(depts, u => u.deptId, d => d.id, (o, i) => i.name)`
  on both providers.
