# Tasks: CUD Knex provider

## 1. Shared `cud.ts` fixes (same as Array 1.1–1.4 — implement once)

- [ ] 1.1 Callable `Database.from` signature; `KnexDatabase.from(tableName: string): TableSource<Entry>`.
- [ ] 1.2 Central `forceUnique` enforcement consumed by Knex `doX` (return count or rows; base class validates).
- [ ] 1.3 Example `undefined`-skip / `null`-`whereNull` lowering consistent with `matchesExample` semantics.
- [ ] 1.4 `handle = { knex, tableName }` convention documented; views have none.

## 2. Knex provider implementation (`packages/knex/src/cud.ts`)

- [ ] 2.1 `KnexDatabase extends ADatabase` (`from`, `createTransaction()` → `knex.transaction()`).
- [ ] 2.2 `KnexTableSource extends ATableSource` (chains return plain `KnexQuerySource`).
- [ ] 2.3 `doInsert` (single/array, `returning` via `.returning('*')` + post-process; MySQL fallback documented).
- [ ] 2.4 `doUpdate/doDelete` (Example object-where + Predicate `toKnexWhere`; function Updater read-modify-write on same trx).
- [ ] 2.5 `doUpsert` (select-then-write, Example-seeded insert merge, last-writer-wins documented).
- [ ] 2.6 `KnexEditSession` (`commit`/`rollback` over trx; verbs scoped to trx).
- [ ] 2.7 Re-export from `packages/knex/src/index.ts`.

## 3. Tests and validation

- [ ] 3.1 New `packages/knex/tests/cud-knex.test.ts` (sqlite): mirror of `cud-array.test.ts` scenario names — selection parity (Example null/undefined, Predicate SQL == `where().toSQL()`), count+returning, upsert seed merge, forceUnique, session commit/rollback, cross-db rejection.
- [ ] 3.2 Dialect notes: pg best-effort, MySQL `returning` fallback assertion (throws or second-select — one behavior, documented).
- [ ] 3.3 Run `pnpm --filter @linq.ts/knex test` + `tsc --noEmit`; fix regressions.
