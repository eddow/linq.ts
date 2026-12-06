# Spec Delta

## ADDED Requirements

### Requirement: Partial predicates for counts

Count and longCount SHALL accept partial-object predicates using shared read matching semantics across memory, Knex, IndexedDB, and supported synchronous/client-evaluated paths. They SHALL preserve existing window semantics and numeric result types. Omitted predicates SHALL retain unfiltered counting, and empty matches SHALL count every row in the applicable window.

#### Scenario: Matching counts
- **WHEN** count and longCount receive `{ active: true }` on rows containing two active entries
- **THEN** both return two on every provider.

#### Scenario: Window and empty cases
- **WHEN** count or longCount receives a partial object on a paginated or empty source
- **THEN** it counts matches according to existing window semantics and returns zero for an empty source.

#### Scenario: Group count
- **WHEN** a grouped inner synchronous sequence counts with a partial object
- **THEN** it returns the number of matching group entries.
