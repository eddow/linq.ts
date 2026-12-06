# Spec Delta

## ADDED Requirements

### Requirement: Partial predicates for quantifiers

Any and all SHALL accept partial-object predicates using shared read matching semantics on memory, Knex, and IndexedDB and their supported synchronous or client-evaluated paths. Any SHALL test whether a match exists. All SHALL test whether every row matches, including nullable fields. Predicate-less any SHALL retain its existing meaning.

#### Scenario: Mixed matching rows
- **WHEN** a sequence contains one Ada row and one Grace row and both quantifiers receive `{ name: 'Ada' }`
- **THEN** any returns true and all returns false on every provider.

#### Scenario: Nullable counterexample
- **WHEN** a row has a null name and all receives `{ name: 'Ada' }`
- **THEN** all returns false, including on SQL.

#### Scenario: Empty sequence and empty predicate
- **WHEN** any and all receive `{}` on an empty sequence
- **THEN** any returns false and all returns true.

#### Scenario: Nonempty empty match
- **WHEN** any and all receive an undefined-only partial object on a nonempty sequence
- **THEN** both return true.
