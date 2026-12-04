# query-materialization Specification (delta)

## MODIFIED Requirements

### Requirement: DefaultIfEmpty fallback
The system SHALL provide `defaultIfEmpty(dft?)` returning a `QuerySource<Input>` / `SubQuerySource<Input>` that yields the source rows unchanged when non-empty, otherwise yields `[dft]` if provided or `[]` when omitted.

#### Scenario: Non-empty passes through
- **WHEN** running `from([1,2]).defaultIfEmpty(99).toArray()`
- **THEN** the result is `[1,2]` on both providers.

#### Scenario: Empty yields default then chains
- **WHEN** running `from(users).where(u => u.age > 100).defaultIfEmpty(fallback).select(u => u.name).toArray()`
- **THEN** the result is `[fallback.name]` on both providers; Knex emits the same single `SELECT` with client-side fallback only when the probe returns zero rows.

#### Scenario: Empty without default stays empty
- **WHEN** running `from(users).where(u => u.age > 100).defaultIfEmpty().toArray()`
- **THEN** the result is `[]` on both providers.

#### Scenario: Fallback for empty query
- **WHEN** running `from(users).where(u => u.age > 100).defaultIfEmpty(fallbackUser)`
- **THEN** the chainable form returns `[fallbackUser]` from `.toArray()` on both providers (legacy scalar `await q.defaultIfEmpty(x)` migrates to `await q.defaultIfEmpty(x).first()`).
