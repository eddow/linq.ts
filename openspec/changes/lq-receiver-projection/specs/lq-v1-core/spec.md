# LQ core delta

## ADDED Requirements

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
