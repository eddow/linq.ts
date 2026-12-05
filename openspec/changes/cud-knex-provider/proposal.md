# Proposal: CUD Knex provider (`cud-knex-provider`)

## Why

Same core gap as `cud-array-provider`, other side: `packages/knex/src/index.ts` (`KnexQuerySource`) is read-only. Without a Knex `Database`/`TableSource`, the `cud.ts` contract has no SQL backend — `t.update/t.delete/t.upsert` with Example or Predicate selections never reach `whereRaw`, function Updaters never lower, and `returning`/`allowFullTable`/`forceUnique`/transactions have no dialect behavior.

## What Changes

- New `KnexDatabase extends ADatabase` holding the `Knex` connection + `from(tableName)`; `handle = { knex, tableName }`.
- New `KnexTableSource extends ATableSource` (root-only; query chaining returns plain `KnexQuerySource`).
- `doInsert/doUpdate/doDelete/doUpsert` via Knex query builder: Example ⇒ `where` object form (`null → IS NULL`, `undefined` keys skipped); Predicate ⇒ `parsePredicate` + `toKnexWhere` (same compiler as `where()`); function Updater/Upserter ⇒ read-modify-write inside the same connection/trx (arbitrary closures are not compilable — never `eval` them to SQL).
- `returning` via `.returning('*')` on pg/sqlite, documented fallback (second `select` or explicit error) on dialects without support (MySQL).
- `KnexEditSession extends AEditSession` over `trx`: `commit → trx.commit`, `rollback → trx.rollback`; all verbs run on the trx handle.
- Parity tests `packages/knex/tests/cud-knex.test.ts` (sqlite) mirroring `cud-array.test.ts`.

## Capabilities

### New Capabilities
- `cud-knex`: SQL-backed CUD tables, Example-to-`where` + Predicate-to-`whereRaw` selection, read-modify-write for function updaters, dialect-aware `returning`, trx-backed sessions.

### Modified Capabilities
- None (additive; `toKnexWhere/toKnexExpr` reuse, no compiler change).

## Impact

- Code: `packages/knex/src/cud.ts` (new) + `index.ts` re-export, `packages/core/src/cud.ts` shared fixes (same three as Array: callable `from`, `forceUnique`, `matchesExample` — Knex uses the *semantics*, compiled to SQL, not the JS helper directly).
- NOT breaking: read path and expression compiler untouched.
- Dialect risk: `returning` + `IS NULL` + trx behavior verified on sqlite first, pg best-effort; MySQL divergence documented, not papered over.
