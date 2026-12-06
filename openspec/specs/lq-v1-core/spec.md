# lq-v1-core Specification

## Purpose

The `lq` tagged-template tag provides C#-parity `from`/`where`/`orderby`/`select`
query-comprehension syntax as lazy sugar over existing `QuerySource` methods.

## Requirements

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
with `src: Entry[] | SubQuerySource<Entry> | QuerySource<Entry>`; the base chain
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

### Requirement: Receiver shorthand in select projections
A select projection SHALL accept `receiver.{ ... }` when the receiver is a visible range variable. Its body SHALL follow the ordinary LQ object projection rules. A bare field `key` SHALL expand to `key: receiver.key`. Explicit entries SHALL use ordinary expression scope. The expanded projection SHALL have the same provider behavior and laziness as its ordinary object form.

#### Scenario: Computed field alongside a copied field
- **WHEN** a query selects `u.{ id, name: u.name.toLowerCase() }`
- **THEN** it behaves like `select { id: u.id, name: u.name.toLowerCase() }` on both Array and Knex.

#### Scenario: Receiver shorthand in a joined projection
- **WHEN** both `u` and `d` are visible and a query selects `u.{ id, department: d.name }`
- **THEN** it copies `u.id` and evaluates `d.name` under the same rules as the expanded object.

#### Scenario: Bare output field shares a name with a local binding
- **WHEN** a visible binding named `id` exists and a query selects `u.{ id }`
- **THEN** the projected `id` reads `u.id`.

#### Scenario: Receiver outside the projection scope
- **WHEN** the receiver is not a visible range variable
- **THEN** LQ diagnoses the receiver in the select clause.

### Requirement: Unique object projection fields
An LQ object projection SHALL reject duplicate output names using the same validation for ordinary and receiver-qualified forms. Validation SHALL use output property names, including recognized alternate spellings of the same key.

#### Scenario: Bare field collides with an explicit field
- **WHEN** a query selects `u.{ name, name: u.name.toLowerCase() }`
- **THEN** LQ rejects the duplicate just as it rejects `{ name: u.name, name: u.name.toLowerCase() }`.
