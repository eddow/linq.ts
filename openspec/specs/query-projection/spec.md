# query-projection Specification

## Purpose

Shape-preserving and computed object projections evaluated identically in memory and in SQL.

## Requirements

### Requirement: Field projection
The system SHALL provide `select(selector)` projecting each row to the selector's object shape with renamed fields allowed.

#### Scenario: Project name and age
- **WHEN** running `from(users).select(u => ({ a: u.name, b: u.age })).toArray()`
- **THEN** both providers return 4 rows with exactly keys `a` and `b` in selector order.

### Requirement: Computed projection expressions
The system SHALL evaluate string transforms (`toUpperCase`), boolean expressions (`u.age >= 18`), template literals and `concat` inside `select()` identically on both providers.

#### Scenario: Uppercase name plus adult flag
- **WHEN** running `select(u => ({ name: u.name.toUpperCase(), isAdult: u.age >= 18 }))` over users
- **THEN** both providers return uppercased names with correct flags; Knex wraps the boolean in the marker CASE so it round-trips to true/false.

#### Scenario: Template literal concatenation
- **WHEN** running `select(u => ({ email: `${u.name} ${u.email}` }))` over users
- **THEN** both providers return space-joined strings for all rows.
