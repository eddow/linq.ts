# Spec Delta

## ADDED Requirements

### Requirement: CUD grammar artifact parity

The shared grammar definition SHALL include operation-first update/insert/delete and their permitted clause positions. Generated TextMate, Monarch, Tree-sitter, injection, and editor artifacts SHALL recognize write templates. Identical words used as properties, strings, or object keys SHALL retain their expression roles instead of splitting clauses.

#### Scenario: Write keyword used as a property
- **WHEN** a template contains `update u in ${users} where u.delete === false select { update: u.update }`
- **THEN** the parser and highlighting distinguish operation/clause boundaries from member and object-key names.

#### Scenario: Regeneration
- **WHEN** grammar artifacts are regenerated
- **THEN** write syntax appears consistently and the existing stale-artifact check detects missing regeneration.
