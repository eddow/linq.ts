# Spec Delta

## ADDED Requirements

### Requirement: Partial predicates for element access

First, single, last, and their OrDefault variants SHALL accept partial-object predicates using the shared read matching contract on all three providers and synchronous sources. Existing ordering, window, cardinality, and default/error behavior SHALL be preserved. Objects in the predicate position SHALL be applied as filters, with fallback values supplied in the existing default argument position.

#### Scenario: All element families
- **WHEN** an ordered source contains multiple matching rows and first, single, and last receive the same partial object
- **THEN** first and last return the respective matching rows and single rejects multiple matches on every provider.

#### Scenario: Missing match defaults
- **WHEN** firstOrDefault, singleOrDefault, or lastOrDefault receives a partial object matching no rows and a second fallback argument
- **THEN** each returns that fallback, and without the fallback returns null.

#### Scenario: Omitted predicate
- **WHEN** an OrDefault method receives null or undefined in its predicate position
- **THEN** it retains its existing unfiltered default behavior.

#### Scenario: Shared and fallback execution
- **WHEN** partial predicates are used on synchronous grouped sequences or supported provider client-evaluated paths
- **THEN** the predicate is forwarded and evaluated with the same matching and cardinality rules.
