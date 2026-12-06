# Proposal

## Why

Direct writes currently require dropping down to command executors to coordinate transactions. Named targets and a callback let callers express one atomic operation with ordinary query roots and automatic settlement.

## What Changes

- Add `db.transaction({ users, audit }, async ({ users, audit }) => result)` to transaction-capable direct provider views.
- Supply transaction-bound roots under the same names, preserving entry types and direct write methods, with reads observing staged writes.
- Commit after successful callback completion and resolve its result after commit. Roll back callback failures and propagate errors.
- Add a shared optional capability for scoped transaction reads and declared targets, implemented by memory and Knex providers.
- Reject foreign or invalid targets before callback execution and guard escaped roots after settlement.

## Capabilities

### New Capabilities

- `direct-transactions`: Named target callback transactions, root binding, lifecycle, typing, and capability exposure.

### Modified Capabilities

- `cud-array`: Extend memory transactions with guarded transaction-scoped query execution suitable for direct roots.
- `cud-knex`: Add transaction-scoped reads and writable root composition for the direct engine.

## Impact

Core CUD contracts, direct engine exports and types, memory transaction execution, Knex transaction queries and writable roots, focused runtime and compile-time tests, and direct engine documentation. Provider and engine imports remain governed by the existing separation contract. Existing manual `beginTransaction()` callers remain supported. IndexedDB implementation and nested transaction/savepoint APIs are outside this change.
