# Proposal

## Why

Clients need to detect whether a record changed since the version they last read and resolve conflicts across request boundaries. A composable versioned provider can enforce this consistently for direct CRUD and EFL without retaining server-side edit baselines or sessions.

## What Changes

- Add `versioned(provider, versionField = 'version')` as a CUD wrapper usable underneath existing engines.
- Discover target version fields through provider metadata, including explicit declarations for schemaless memory and IndexedDB resources.
- Require expected versions for single-entity updates/deletes on versioned targets, atomically compare before mutation, and advance versions on successful updates.
- Return typed, serializable conflict details with the current readable record, or a distinct missing-entity result, while preserving existing CUD success result types.
- Initialize inserted records at version 1 and prevent arbitrary assignment of managed versions.
- Preserve version enforcement in transactions and atomic batches, including EFL saves, with rollback on conflicts.
- Document FE-held records, patch/version requests, conflict handling, and resubmission using the latest observed version in docs-site.

## Capabilities

### New Capabilities

- `versioned-cud`: Target metadata, conditional versioned writes, conflict reporting, engine composition, and request-independent resolution.

### Modified Capabilities

## Impact

A new core versioned entry, additive CUD command and provider capability contracts, memory/Knex/IndexedDB metadata and conditional-write adapters, direct CRUD version options, EFL integration, transaction/batch propagation, tests, and docs-site guidance. Targets without the configured field retain their provider behavior. This proposal includes no server-side baseline storage or merge resolver. Initial versioned updates/deletes address a complete entity identity, and bulk update/delete, upsert, and mergeFrom on versioned targets reject until per-entity expected-version semantics are defined.
