# Proposal

## Why

The current CUD commands accept rows or per-row patches. They cannot represent a source query matched to a writable target with optional update and insert actions. A grouped source therefore cannot drive a set-oriented write through the CUD contract.

## What Changes

- Add an owner identity to query sources, including handle-less views, and preserve it through query composition. Writable targets continue to carry their write handle.
- Add one `mergeFrom` command kind to the shared write contract. It carries a source query, a target-to-source match, and at least one of `whenMatched` and `whenNotMatched`.
- Implement the command in `MemCrudProvider` for array and set targets, including transaction staging, count results, and returned row snapshots.
- Define match cardinality and atomic failure behavior so the command can later be lowered by the Knex provider without changing its meaning.

## Capabilities

### New Capabilities

- `cud-merge`: source-query-driven merge writes and their result, match, and atomicity semantics.
- `query-source-ownership`: provider provenance for query roots and derived views without requiring a write handle.

### Modified Capabilities

None.

## Impact

`packages/core/src/query.ts`, `packages/core/src/cud.ts`, `packages/core/src/mem-linq.ts`, `packages/core/src/mem.ts`, and query/memory CUD tests. Knex query-source construction and composition also need to propagate the owner. The Knex provider is outside this change, but the command must retain the source query as a plan for future SQL lowering.
