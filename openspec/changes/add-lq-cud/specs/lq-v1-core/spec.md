# Spec Delta

## MODIFIED Requirements

### Requirement: Tag entry and laziness

The system SHALL provide `lq` as a default export tag with one common QuerySource-compatible static API for read and write templates, without discriminating by template content. Read templates SHALL return lazy ordinary query sources with existing terminal behavior. Write templates SHALL return lazy write-only query sources supporting count/toArray and await-as-count. Ordinary QuerySource implementations SHALL remain non-thenable.

#### Scenario: Basic from-where-select stays lazy
- **WHEN** running `` lq`from u in ${users} where u.age > 25 select u.name` ``
- **THEN** no work executes until a terminal pulls, and `.toArray()` returns the
  same rows as `from(users).where(u => u.age > 25).select(u => u.name).toArray()`
  on both providers.

### Requirement: Placeholder roles and provider inference

The system SHALL require `in ${src}` sources to be exactly one `${...}` placeholder
with `src: Entry[] | SubQuerySource<Entry> | QuerySource<Entry>` and a readable runtime capability; write-only sources SHALL reject before consumption. The base chain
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

#### Scenario: Write source rejected as base
- **WHEN** a write-only query source is supplied as a base source, including after its toArray completed
- **THEN** the template rejects explicitly without triggering or reusing its mutation result.

