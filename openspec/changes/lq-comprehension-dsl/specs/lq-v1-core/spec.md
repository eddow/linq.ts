# lq-v1-core Specification

## Purpose

The `lq` tagged-template tag provides C#-parity `from`/`where`/`orderby`/`select`
query-comprehension syntax as lazy sugar over existing `QuerySource` methods.

## ADDED Requirements

### Requirement: Tag entry and laziness

The system SHALL provide `lq` as a default export tag returning a lazy
`QuerySource<Output>`; chaining builds deferred work and only terminals
(`toArray`, `first`, `count`, … — always method syntax outside the template)
execute it.

#### Scenario: Basic from-where-select stays lazy
- **WHEN** running `` lq`from u in ${users} where u.age > 25 select u.name` ``
- **THEN** no work executes until a terminal pulls, and `.toArray()` returns the
  same rows as `from(users).where(u => u.age > 25).select(u => u.name).toArray()`
  on both providers.

### Requirement: Placeholder roles and provider inference

The system SHALL require `in ${src}` sources to be exactly one `${...}` placeholder
with `src: Input[] | SubQuerySource<Input> | QuerySource<Input>`; the base chain
is the given query when a (sub)query source is passed, otherwise an Array query
over the rows. Value placeholders in predicate/projection position SHALL bind as
parameters (never text-interpolated).

#### Scenario: QuerySource as base
- **WHEN** running `` lq`from u in ${existingQuery} where u.age > 25 select u` ``
- **THEN** the template continues the given query's chain with identical semantics.

#### Scenario: Constant binds as parameter
- **WHEN** running `` lq`from u in ${users} where u.age > ${min} select u` ``
- **THEN** Knex emits a `?` binding for `min` and Array closes over the value;
  rows match `from(users).where(u => u.age > min)` in both cases.

### Requirement: From-where-orderby-select desugaring

The system SHALL support single `from` + repeatable `where` + `orderby` +
terminal `select` in v1: chained `where` composes conjunctively;
`orderby k [ascending|descending] (, k2 …)` maps the first key to
`orderBy`/`orderByDescending` and the rest to `thenBy`/`thenByDescending`
(`ascending` is the default); `select` accepts object literals, scalar
expressions, and the bare range variable. All expression fragments reuse the
existing translatable expression surface.

#### Scenario: Orderby with direction mix
- **WHEN** running `` lq`from u in ${users} where u.age > 20 orderby u.dept, u.age descending select u.name` ``
- **THEN** results equal
  `from(users).where(u => u.age > 20).orderBy(u => u.dept).thenByDescending(u => u.age).select(u => u.name)`.
