# Design: CUD Knex provider

## Context

The read path already compiles predicates through `parsePredicate` and `toKnexWhere`. `WriteTarget<Entry>` extends `QuerySource<Entry>` and carries `owner` and `handle`. `ACud` validates ownership and empty update/delete partial matches, then dispatches one command with a count or rows result mode.

## Decisions

1. A Knex writable root carries a handle identifying the table and parent connection. Query chains return ordinary `KnexQuerySource` values. The provider may offer a convenient table factory without changing the core `CUD` interface.
2. Partial matches skip `undefined`, use `whereNull` for null, and parameterize other values. Predicate matches reuse the existing read compiler. If a predicate cannot compile, reject before writing.
3. `doExecute` handles all command kinds and both result modes. Returning rows are decoded with existing query post-processing. Delete returns pre-delete rows. Dialects without reliable row returning reject `executeReturning` before mutation unless a correct transactional emulation is implemented.
4. Function patches read matching rows, evaluate the callback once per row, then write each patch against an identifiable row in one transaction. If the provider cannot identify rows uniquely or preserve the required atomicity, reject before mutation. `undefined` patch fields are ignored.
5. Upsert uses the command's explicit `insert` row on a miss and `patch` on a hit. Concurrency guarantees require an appropriate database constraint or transaction strategy; document the implemented behavior.
6. `expected: 'one'` is checked before mutation using the same scoped transaction. The provider must prevent partial writes if the count differs. A transaction executor exposes `owner = parent.owner`, uses its Knex transaction handle, and rejects commands after completion.

## Verification

Test SQL match compilation, count and rows modes, callback updates, upsert hit/miss, atomic cardinality failures, owner checks, and transaction commit/rollback on sqlite.
