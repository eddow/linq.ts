# Proposal

## Why

Applications need request-local entity identity and change tracking while keeping the existing query language and provider independence. EFL lets a request edit decorated class instances and persist its accumulated changes atomically when the request succeeds.

## What Changes

- Add an entity-framework-light engine with typed registration through `entityFrameworkLight(provider, { users: User })` and explicit `openSession()`, `saveChanges()`, and `dispose()` lifecycle.
- Register persistent auto-accessors using field decorators with key and dbName metadata, and enforce engine-controlled construction.
- Preserve entity provenance through queries, joins, and projections, materializing and caching the selected entity type only when appropriate.
- Refresh clean fields on cache hits while preserving local edits, track changes to mapped accessors, and allow user-authored relationship getters/setters.
- Add `users.create(values)`, tracked `entity.delete()`, and deferred `users.remove(partialMatch)` without loading rows.
- Support explicitly mapped view entities, read-only by default, with separate read and write mappings when persistence is enabled.
- Add provider-neutral atomic batch persistence, with adapters for memory, Knex, and IndexedDB, so saveChanges performs one atomic flush across the session's affected targets.
- Document entity setup, session/request lifecycle, query behavior, views, and provider constraints in docs-site.

## Capabilities

### New Capabilities

- `entity-framework-light`: Registration, decorated entities, sessions, identity, query materialization, change tracking, and atomic persistence.

### Modified Capabilities

- `provider-indexeddb`: Atomic multi-store command batches on one database for entity persistence.

## Impact

A new core EFL engine entry and package exports, shared query materialization/provenance and atomic-batch contracts, memory/Knex/IndexedDB adapter support, integration tests including LQ, and docs-site navigation and examples. Depends on the partial-query-predicates change for object predicates. Coordinate shared transaction work with add-direct-crud-transactions without requiring its callback API. Concurrency automation belongs to a separate shared feature. Relationship loading/cascades and entity-session callbacks are outside this change.
