# Spec Delta: query-source-ownership

## Purpose

Identifies the provider that created a query source so write operations can assess source compatibility without requiring a writable table handle.

## ADDED Requirements

### Requirement: Query source owner

Every query source SHALL expose an owner identity. Derived views SHALL retain the owner of the provider executing their query, including views without a writable handle. Only writable targets SHALL require a write handle.

#### Scenario: Derived view
- **WHEN** a provider creates a query root and the caller filters, projects, or groups it
- **THEN** each derived query source exposes that provider's owner and can exist without a write handle.

#### Scenario: Writable root
- **WHEN** a provider creates a writable root
- **THEN** it exposes the same owner identity used by its queries and also exposes a write handle.

### Requirement: Source compatibility at execution

A provider executing a source-driven write SHALL inspect the source query's owner before execution. It SHALL accept a source it can execute or materialize and reject an unsupported source before changing the target.

#### Scenario: Memory merge from another provider
- **WHEN** a memory merge receives a query source owned by another provider and that query can be enumerated
- **THEN** the memory provider materializes the source once and applies the merge.

#### Scenario: Unsupported source
- **WHEN** a provider cannot execute or materialize a source query for a merge
- **THEN** it rejects the command before changing the target.
