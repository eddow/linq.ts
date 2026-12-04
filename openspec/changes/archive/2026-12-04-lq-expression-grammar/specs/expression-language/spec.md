# Spec Delta

## MODIFIED Requirements

### Requirement: Comparison and arithmetic operators

The system SHALL translate `=, !=, <, >, <=, >=` and `+, -, *, /, %` over columns, literals and nested sub-expressions with bound parameters and no value interpolation. The expression language is JS-compatible: each fragment parses as an `acorn` `ecmaVersion: 2020` expression fragment (the surface the expression grammar in `grammar-def.ts` derives from).

#### Scenario: Nested arithmetic predicate

- **WHEN** querying `where(u => u.age > 18 && (u.name.startsWith('A') || u.salary + 1000 > 60000))`
- **THEN** Knex emits bound parameters and returns the same rows as the Array provider.

### Requirement: String boolean null operators

The system SHALL translate `toUpperCase/toLowerCase/startsWith/endsWith/contains/concat/replace/substring/indexOf/length/trim`, boolean `&&, ||, !`, `isEmpty/isNullOrEmpty/isNull/isNotNull/like`, null-coalescing `??` and ternary `?:`, plus `Math.floor/ceil/round/abs`. These are the call/operator names the expression grammar highlights.

#### Scenario: Computed flag and null fallback

- **WHEN** selecting `(u) => ({ name: u.name.toUpperCase(), bonus: u.salary * 1.1, flag: u.age >= 18 })` and filtering `u.managerId == null`
- **THEN** rows carry computed values with boolean markers round-tripped, and null checks compile to `IS NULL`.
