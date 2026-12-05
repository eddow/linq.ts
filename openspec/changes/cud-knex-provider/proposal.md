# Proposal: CUD Knex provider

## Why

The Knex query provider has no write implementation for the current `WriteTarget` and `WriteCommand` contract.

## What Changes

- Add a Knex writable root implementing `WriteTarget<Entry>` with a connection/table handle and normal query behavior.
- Add a Knex `ACud` executor implementing `doExecute(target, command, result)` for insert, update, delete, and upsert. `execute` returns a count and `executeReturning` returns rows.
- Compile partial matches to parameterized SQL and predicates through the query provider's existing predicate compiler. Handle function patches with scoped read/modify/write operations.
- Implement `TransactionalCUD.beginTransaction()` using Knex transactions whose executor shares the parent owner.
- Test sqlite behavior and document dialect-specific row-returning support.

## Impact

Implementation belongs in the Knex provider and its exports. `cud.ts` needs changes only if an actual implementation gap is found. Direct table methods and `from(tableName)` are outside the current CUD contract.
