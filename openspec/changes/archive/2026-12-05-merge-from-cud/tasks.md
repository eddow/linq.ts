# Tasks

## 1. Query source ownership

- [x] 1.1 Add a required opaque owner to the shared query shape and keep write handles specific to `WriteTarget`; verify handle-less query views typecheck and writable roots inherit the owner.
- [x] 1.2 Propagate owner through memory and Knex query roots, factories, and derived sources; verify filtering, projection, grouping, and direct source construction preserve a stable owner.

## 2. Shared CUD contract

- [x] 2.1 Add the typed `mergeFrom` command with a query source, match, and at least one action in `cud.ts`; verify TypeScript accepts distinct source and target entry types and rejects a command without actions.
- [x] 2.2 Thread the source entry type through `execute`, `executeReturning`, and `ACud.doExecute` while preserving existing command calls; verify core and dependent package typechecks.

## 3. Memory merge execution

- [x] 3.1 Inspect source ownership, materialize source rows once and detect duplicate matches in both directions before mutation in `mem.ts`; verify tests for update-only, insert-only, both actions, and duplicate rejection on arrays and sets.
- [x] 3.2 Compute actions from snapshots, apply changes atomically, and return source-ordered affected snapshots; verify callback errors leave backing collections unchanged and count equals returned-row length.
- [x] 3.3 Run merge against staged transaction targets and verify commit, rollback, staged-source queries, and self-source pre-merge behavior on arrays and sets.

## 4. Integration

- [x] 4.1 Run core tests, core/Knex/lq typechecks, and strict OpenSpec validation; resolve any cross-package contract regressions.
