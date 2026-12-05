# Design: CUD Knex provider

## Context

`packages/knex/src/index.ts` owns the read compiler (`parsePredicate` → `toKnexWhere`, `parseObject` → `toKnexSelect`); `engine.ts` lowers `DbValue` to parameterized `whereRaw/select/order`. No write path exists. Constraints: predicates are real closures (compilable via the existing parser — same input `where()` accepts); function Updaters/Upserters are arbitrary JS (not compilable — read-modify-write is the only sound lowering); dialects differ on `returning` (pg/sqlite yes, MySQL no) and trx semantics.

## Goals / Non-Goals

**Goals:**
- Reuse the read compiler verbatim for Predicate selections (zero new expression surface).
- Example ⇒ object-`where` with `undefined`-skip / `null`-`whereNull` (mirrors `matchesExample` semantics in SQL).
- All verbs trx-aware: same code path runs on `knex` or `trx` via handle swap.

**Non-Goals:**
- Compiling function Updaters to SQL (rejected — closures are opaque; read-modify-write instead).
- `ON CONFLICT` native upsert in v1 (documented last-writer-wins; follow-up change can add dialect upserts reusing the same selection layer).
- MySQL `returning` emulation beyond documented fallback.

## Decisions

1. **New `packages/knex/src/cud.ts`: `KnexDatabase(knex)`, `KnexTableSource(ATableSource, handle={knex,tableName})`, `KnexEditSession`.** Session verbs run `trx(tableName)`; non-session verbs run `knex(tableName)`. `AEditSession.check` compares `t.db !== this.db` — session tables are created bound to the parent `KnexDatabase`.
2. **Predicate selection = `toKnexWhere(parsePredicate(fn))` applied to the write builder.** Guarantees `delete(pred)` generates identical SQL to `where(pred).toSQL()` (spec scenario asserts this).
3. **Function Updater = read-modify-write inside one connection/trx:** `select * where <sel>` → per-row `patch = fn(row)` (object; `undefined`-return ⇒ no-op for that row? — decision: throw, silent skips hide bugs) → `update(patch) where <identity>`; identity = full-row Example match on original values (no PK assumption). Documented N+1; batch path as follow-up.
4. **`returning: true`:** append `.returning('*')` then `postProcessKnexQuery` decode (boolean markers, `_count`); on dialects rejecting `returning`, fall back to `select` after write by affected identity (documented; sqlite path tested).
5. **`forceUnique`:** pre-write `count(*)` with the same selection when flag set (one extra query, acceptable — correctness over round-trips), else driver count. `{}` + no `allowFullTable` throws before any SQL is built (inherited).

## Risks / Trade-offs

- Read-modify-write races under concurrency (no row locks in v1) — documented last-writer-wins; trx at least scopes session writes.
- `whereNull` vs `= NULL` drift if future dialects differ — covered by sqlite parity test asserting Example-null deletes the same rows as Array.
- Boolean-marker `CASE` in `returning('*')` post-processing must round-trip — reuse `postProcessKnexQuery`, no new decoder.
