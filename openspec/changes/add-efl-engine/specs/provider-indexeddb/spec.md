# Spec Delta

## MODIFIED Requirements

### Requirement: Store writes via readwrite transactions

The system SHALL provide CUD writes (`insert/update/patch/delete`) against the same object store through `readwrite` transactions, returning affected counts/rows with the same outcomes as `MemCrudProvider` for single-store operations, and SHALL support explicitly declared atomic command batches across stores in one database. Unsupported cross-database or undeclared atomic scopes SHALL reject before mutation.

#### Scenario: Insert then query round-trip

- **WHEN** inserting rows via the provider CUD target and then running `provider.from('users').toArray()`
- **THEN** the queried rows equal the inserted rows (keyPath keys preserved).

#### Scenario: Cross-store atomic batch

- **WHEN** a declared atomic batch writes two object stores in one database and a later command fails
- **THEN** all writes in the batch are rolled back.

#### Scenario: Cross-store atomicity rejected

- **WHEN** an atomic batch requests stores across databases or outside its declared scope
- **THEN** the provider rejects before mutation.

