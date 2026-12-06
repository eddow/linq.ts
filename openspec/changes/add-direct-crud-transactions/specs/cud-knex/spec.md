# Spec Delta

## ADDED Requirements

### Requirement: Declared SQL transaction targets

The Knex provider SHALL support named callback transactions over writable table roots. Bound reads and writes SHALL execute on the same transaction connection and retain the parent owner. Scoped sources SHALL support existing compatible database-side merge behavior. Query execution after settlement SHALL reject. Writable table roots SHALL be available through directCrud composition.

#### Scenario: Read own insert
- **WHEN** a callback inserts a row and queries its bound table
- **THEN** the query observes the inserted row on the transaction connection.

#### Scenario: Cross-table rollback
- **WHEN** a callback writes two tables and throws
- **THEN** both table writes are rolled back.

#### Scenario: Scoped merge source
- **WHEN** a supported SQL merge uses a bound source updated earlier in the callback
- **THEN** its source plan executes within the same transaction and observes that update.

#### Scenario: Direct table roots
- **WHEN** a caller obtains a writable table root through the composed direct provider
- **THEN** the root exposes direct methods and can be supplied as a named transaction target.
