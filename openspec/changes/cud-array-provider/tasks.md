# Tasks: CUD Array provider

## 1. Core `cud.ts` review fixes (shared with Knex)

- [ ] 1.1 Fix `Database.from(root: never)` to a callable signature (e.g. `from(tableName: string)` or generic root) — `never` makes every call a type error.
- [ ] 1.2 Enforce `WriteOpts.forceUnique` centrally in `ACud` (0 ⇒ throw no-rows, >1 ⇒ throw ambiguous, rollback semantics documented) so providers inherit it.
- [ ] 1.3 Add `matchesExample(row, example)` + `toPredicate(sel)` helpers next to `isExample`; handle `undefined=ignore / null=IS NULL / {}-needs-guard`.
- [ ] 1.4 Remove duplicated doc comment on `ADatabase` vs `ACud`; clarify `TableSource.db: CUD` vs `ATableSource.db: Database` variance in a comment.

## 2. Array provider implementation

- [ ] 2.1 Add `ArrayDatabase extends ADatabase` (store `Map<string, Entry[]>`, `from(name)`, `createTransaction()`).
- [ ] 2.2 Add `ArrayTableSource extends ATableSource` (live-ref `handle`, query chains delegate to `ArrayQuerySource`/`ArraySubQuerySource`).
- [ ] 2.3 Implement `doInsert/doUpdate/doDelete/doUpsert` per spec (clone-on-insert, compute-then-apply, merge order, `returning` clones).
- [ ] 2.4 Implement `ArrayEditSession extends AEditSession` (copy-on-first-touch, `commit` swap, `rollback` discard).
- [ ] 2.5 Re-export through `index.ts` / `provide.ts`.

## 3. Tests and validation

- [ ] 3.1 New `packages/core/tests/cud-array.test.ts`: root-vs-chain, Example null/undefined/{}, Predicate, insert/update/delete/upsert count+returning, forceUnique throw+atomicity, session commit/rollback, cross-db rejection.
- [ ] 3.2 Mirror-matrix checklist shared with `cud-knex-provider` (same scenario names, sqlite vs memory).
- [ ] 3.3 Run `pnpm --filter @linq.ts/core test` + `tsc --noEmit`; fix regressions.
