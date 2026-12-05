# Tasks: CUD Knex provider

## Implementation

- [ ] Add a Knex `WriteTarget<Entry>` root with `owner`, table/connection handle, and ordinary query chaining.
- [ ] Add a Knex `ACud` executor implementing `doExecute(target, command, result)` for all four command kinds.
- [ ] Lower partial matches and predicates to parameterized SQL using the existing query compiler.
- [ ] Implement partial and function patches with scoped reads and writes where needed; enforce `expected: 'one'` before mutation.
- [ ] Implement count and row-returning modes, including delete pre-image rows and a defined behavior for unsupported dialects.
- [ ] Implement `TransactionalCUD.beginTransaction()` and a Knex `Transaction` sharing the parent owner, with lifecycle guards.
- [ ] Export the provider entry points.

## Verification

- [ ] Test sqlite command behavior, SQL predicate parity, count and rows, callback updates, upsert, ownership, cardinality, and commit/rollback.
- [ ] Document and verify the chosen behavior for dialects without reliable row returning.
- [ ] Run Knex tests and typecheck.
