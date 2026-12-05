# Design: CUD Array provider

## Context

`WriteTarget<Entry>` extends `QuerySource<Entry>` and carries `owner` and `handle`. `ACud` checks ownership and calls `assertWriteAllowed` before dispatching to `doExecute`. The Array provider already offers live queries over arrays.

## Decisions

1. An Array writable root exposes the backing `Entry[]` as its handle. Existing query chains read that array and return ordinary query sources. A provider factory may create roots from arrays or named stores without imposing that choice on `cud.ts`.
2. Partial matches ignore `undefined`, compare `null` as null, and compare other values using the Array query provider's existing equality semantics. Predicate matches run on each row. This matching logic lives in the Array provider.
3. `doExecute` returns either count or rows according to its `result` argument. Inserted and returned rows are clones. Update results are post-update snapshots. Delete results are pre-delete snapshots.
4. A function patch runs once per matched row against the current row. Compute all matches and patches before mutation so callback errors do not leave partial changes. Ignore `undefined` patch fields.
5. Upsert uses the command's explicit `insert` row on a miss and its `patch` on a hit. It does not derive the inserted row from `match`. `expected: 'one'` applies to update and delete and must reject zero or multiple matches before mutation.
6. An Array transaction extends `ACud` and implements `Transaction`. It exposes `owner = parent.owner`, stages writes in private copies, and applies them on commit. It rejects execution after commit or rollback. Existing roots remain valid because ownership is shared.

## Verification

Check ownership across databases and within transactions, all command variants in both result modes, empty partial match guards, predicate and function patch behavior, atomic failures, and commit/rollback visibility.
