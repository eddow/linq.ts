# Design: CUD memory provider

## Context

`WriteTarget<Entry>` extends `QuerySource<Entry>` and carries `owner` and `handle`. `ACud` checks ownership and calls `assertWriteAllowed` before dispatching to `doExecute`. The memory provider already offers live queries over arrays.

## Decisions

1. The executor specializes `ACud` with an memory handle type. An memory writable root exposes a live `Entry[] | Set<Entry>` as its handle. Existing query chains read that collection and return ordinary query sources. A provider factory may create roots from arrays or sets without imposing that choice on `cud.ts`.
2. Partial matches ignore `undefined`, compare `null` as null, and compare other values using the Array query provider's existing equality semantics. Predicate matches run on each row. This matching logic lives in the memory provider.
3. `doExecute` returns either count or rows according to its `result` argument. Inserted and returned rows are clones. Update results are post-update snapshots. Delete results are pre-delete snapshots.
4. Predicate and patch callbacks receive snapshots of current rows. A function patch runs once per matched row. Compute all matches and patches before mutation so callback errors do not leave partial changes, even when callbacks mutate their arguments. Ignore `undefined` patch fields.
5. Upsert uses the command's explicit `insert` row on a miss and its `patch` on a hit. It does not derive the inserted row from `match`. `expected: 'one'` applies to update and delete and must reject zero or multiple matches before mutation.
6. An memory transaction extends `ACud` and implements `Transaction`. It exposes `owner = parent.owner`, stages writes in private copies, and applies them on commit to the original array or set. `transaction.query(target)` reads the staged view through an ordinary query source. It rejects queries and writes after commit or rollback. Existing roots remain valid because ownership is shared.

## Verification

Check ownership across databases and within transactions, all command variants in both result modes, empty partial match guards, predicate and function patch behavior, atomic failures, and commit/rollback visibility.

The query pipeline and `DirectQuerySource` live in `mem-linq.ts`. `MemCrudSource` extends `MemQuerySource` directly, while `MemCrudProvider` implements both `QueryProvider` and `TransactionalCUD` in `mem.ts`. Primitive iterables remain queryable through `from`, and writable roots require object entries.
