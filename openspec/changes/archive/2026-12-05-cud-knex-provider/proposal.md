# Proposal: CUD Knex provider

## Why

The Knex query provider has no write executor for the current `CUD` contract. The contract now includes source-driven `mergeFrom`, and query views carry owner identity without a write handle. The Knex plan needs to implement those shapes and state which writes can stay in SQL.

## What Changes

- Add a `KnexCrudProvider` that supplies query roots and executes writes, with a writable `KnexCrudSource` root. Derived views retain owner identity and have no write handle.
- Implement `insert`, `update`, `delete`, and `upsert` through `ACud.doExecute`. Preserve separate affected-count and affected-row results.
- Compile supported `mergeFrom` commands from a Knex source query into database-side SQL. Reject unsupported source owners, expressions, and dialects before writing.
- Add transaction executors sharing their parent provider's owner identity and running every supported command on the transaction connection.
- Test sqlite behavior for the four basic commands and explicit merge rejection, plus PostgreSQL integration coverage for SQL-native merges where a PostgreSQL test database is available.

## Capabilities

### New Capabilities

- `cud-knex`: SQL-backed CUD roots, writes, results, transactions, and source-driven merge support.

### Modified Capabilities

None. Query-source ownership is specified by the separate `merge-from-cud` change.

## Impact

`packages/knex/src/index.ts`, a Knex CUD implementation module if needed, and Knex tests. The implementation uses the current `QuerySource.owner`, `WriteTarget.handle`, `WriteCommand<Target, Source>`, and `ACud` contracts. `mergeFrom` support depends on the shared command introduced by `merge-from-cud`.
