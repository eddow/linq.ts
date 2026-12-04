# lq-v2-left-join Specification

## Purpose

Optional relationships use the C# `join…into` + `DefaultIfEmpty` pattern, lowered
directly to `LEFT JOIN` rather than a two-step group-then-default composition.

## ADDED Requirements

### Requirement: DefaultIfEmpty left-join pattern

The system SHALL special-case `join … into g` followed by
`from v in g.DefaultIfEmpty()` (optional `${dft}` default) as a `LEFT JOIN`
single statement on Knex and a null-extended hash join on Array, rather than a
two-step `groupJoin`+`defaultIfEmpty` lowering.

#### Scenario: Users with optional department
- **WHEN** running `` lq`from u in ${users} join d in ${depts} on u.deptId equals d.id into g from d in g.DefaultIfEmpty() select { name: u.name, dept: d.name }` ``
- **THEN** department-less users still appear with `null` department fields on both providers.
