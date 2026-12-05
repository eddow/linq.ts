# Proposal: CUD Array provider

## Why

`packages/core/src/cud.ts` defines `WriteTarget`, `WriteCommand`, `CUD`, `ACud`, `Transaction`, and `TransactionalCUD`. The Array query provider has no write executor. This change adds one while preserving live Array query behavior.

## What Changes

- Add an Array writable root implementing `WriteTarget<Entry>` with `owner` and an opaque Array handle. Query chains return ordinary query sources.
- Add an Array executor extending `ACud`. Its `doExecute(target, command, result)` handles insert, update, delete, and upsert. `execute` returns a count and `executeReturning` returns row snapshots.
- Match partial objects and predicates. Apply partial or per-row function patches. Respect `assertWriteAllowed` for empty update/delete matches and enforce `expected: 'one'` before mutation.
- Add `TransactionalCUD.beginTransaction()` returning an Array `Transaction` with the parent's `owner`, staged writes, commit, and rollback.
- Test the command contract and transaction behavior.

## Impact

Implementation belongs in the Array provider and its exports. `cud.ts` needs changes only if an actual implementation gap is found. Direct table methods and `from(tableName)` are outside the current CUD contract.
