# Spec Delta

## ADDED Requirements

### Requirement: Declared memory transaction targets

The memory provider SHALL support named callback transactions over its writable array and Set roots. Bound reads SHALL observe staged writes while the original collections retain committed data until commit. Aliases of the same handle SHALL share staged state. Scoped query execution SHALL reject after settlement, including queries derived before settlement.

#### Scenario: Mixed collections roll back
- **WHEN** a callback updates an array root and a Set root then rejects
- **THEN** both original collections retain their prior contents.

#### Scenario: Aliased target
- **WHEN** two declared names reference the same backing collection and one receives an insert
- **THEN** queries through either bound name observe the inserted row once.

#### Scenario: Deferred read after completion
- **WHEN** a staged query is derived before commit and materialized after commit
- **THEN** its execution rejects.
