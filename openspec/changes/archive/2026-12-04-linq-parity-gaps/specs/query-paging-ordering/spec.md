# query-paging-ordering Specification (delta)

## ADDED Requirements

### Requirement: Natural-order helpers
The system SHALL provide `order()` (ascending) and `orderDescending()` (descending) with no selector, equivalent to `orderBy(x => x)` / `orderByDescending(x => x)` over the element itself.

#### Scenario: Numbers and strings sort naturally
- **WHEN** running `from([3,1,2]).order().toArray()` and `from(['b','a']).orderDescending().toArray()`
- **THEN** results are `[1,2,3]` and `['b','a']` on both providers; Knex orders by the selected scalar.

#### Scenario: ThenBy still chains after natural order
- **WHEN** running `from(users).order().thenBy(u => u.id)` (elements are objects — orders by element identity is provider-defined)
- **THEN** Array and Knex either order by the natural element form or reject with an explicit unsupported message; documented in design.
