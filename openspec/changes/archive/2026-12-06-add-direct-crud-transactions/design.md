# Design

## Context

See proposal.md for motivation. `directPrototype(executor)` already dispatches all writes through any CUD executor. `Transaction` supplies commit/rollback but has no common scoped read contract. Memory has `query(target)` over staged copies. KnexTransaction currently supplies writes only. Knex `from()` returns a read root while `table()` returns a writable root, and the engine currently wraps only `from()`.

The direct provider proxy has its own owner identity, as verified in direct-crud tests. Transaction creation must preserve that composed identity. The pending cross-source join design distinguishes owner from actual execution context. The pending IndexedDB proposal currently excludes multi-store atomic transactions.

## Goals / Non-Goals

The API is `db.transaction({ users, audit }, async ({ users, audit }) => result)`. The callback receives a record of bound roots with ordinary methods. Scope discovery occurs before the callback. Initial adapters are memory and Knex. Savepoints, ambient transaction context, automatic retries, and IndexedDB implementation are excluded.

## Decisions

1. Introduce an additive scoped transaction capability in the shared CUD contracts, retaining existing TransactionalCUD and beginTransaction signatures for existing callers and third-party executors. The capability accepts the declared writable targets at transaction creation and returns a transaction with `query(target)`. This lets future providers determine resource scope before work starts. Providers import shared contracts only. An alternative of adding mandatory methods to Transaction would break existing executors.

2. Add transaction conditionally to DirectProvider's type and runtime surface using that capability. Map every target record entry to a query root plus DirectWrites for its inferred entry type. Accept synchronous values and PromiseLike callback results and return Promise<Awaited<Result>>. Validate own enumerable target entries and owner identity before callback execution. An empty record is accepted and still follows normal callback settlement. Preserve arbitrary property names safely when constructing the callback record.

3. Bind writes to the original target handle and transaction executor, while reads use the scoped query. Memory staged handles must never be resubmitted as live handles. Reuse directPrototype and provider query implementations. Multiple names or roots sharing a handle resolve to one staged resource. Derived queries remain read-only. Add execution guards that survive query cloning and check every terminal/iterator execution, including iteration already in progress when settlement occurs.

4. The engine orchestrates callback and settlement. Invoke callback once, await its result, commit once, then return the value. On callback failure, roll back once. Preserve the callback error identity if rollback succeeds, and use AggregateError([callbackError, rollbackError]) if rollback fails. Commit failure propagates and invalidates bound roots. Provider settlement owns connection cleanup and must avoid a second commit/rollback attempt once settlement has started. Binding failure after opening a transaction also triggers cleanup. Awaited operations define callback completion, so callers must await their work. Automatic retries could repeat external side effects and are excluded.

5. Memory scoped reads reuse stagingFor with guards on execution rather than only query creation. Existing staging and collection replacement semantics remain. This change adds no stronger isolation or conflict detection for concurrent independent memory transactions.

6. Knex scoped reads construct query sources using the transaction connection and parent owner, with guards preserved across cloning. Compose direct writes on writable `table()` roots as well as writable `from()` roots, including their static types, so current Knex read-root behavior stays compatible. Document `db.table<User>('users')` in SQL examples. Keep owner validation separate from actual connection identity and coordinate scoped join provenance with the pending cross-source change. Supported merge plans execute on the transaction connection.

## Risks / Trade-offs

- Escaped lazy queries can outlive the callback. Execution guards must cover derived queries and iterators, verified by lifecycle tests.
- Direct proxy owner identity differs from the original provider. Tests must begin transactions from the composed view and validate against its owner.
- Memory commit currently replaces multiple collections sequentially. Existing collection and concurrency semantics apply. Exercise ordinary array and Set multi-target behavior without claiming database isolation.
- Future IndexedDB support needs explicit declared store scope and its own transaction-lifetime design. The capability carries scope now, while that adapter remains a separate change.

## Migration Plan

Deliver additive shared contracts, adapters, engine composition, and documentation together. Existing manual callers continue using beginTransaction. Validate runtime behavior and inferred types before adoption. Reverting the additive API leaves existing transaction calls usable through their original manual API.
