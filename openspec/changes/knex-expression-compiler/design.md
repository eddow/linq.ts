# Design: knex-expression-compiler

## Context

`engine.ts` pattern-matches only `Variable OP Given` pairs and throws otherwise. `parse.ts:parseGroupResult` has aggregation parsing commented out, so `items.count()` never reaches SQL. `sum/avg/min/max` in `index.ts:96-117` do `` `${column} as sum` `` where `column` is a `DbValue`.

## Goals / Non-Goals

**Goals:**
- One `toKnexExpr(node) → { sql, bindings }` used by where/select/orderBy/aggregations; always parameterized (`??` for identifiers, `?` for values).
- SQLite-green first; Postgres/MySQL-compatible SQL (no dialect-specific functions except documented).
- Boolean results via existing `\uEE10/\uEE11` CASE markers until native booleans land.

**Non-Goals:**
- Joins, subqueries, `skip/take` (next change). JSON aggregation dialects. Native boolean columns.

## Decisions

- Precedence: implement `SqlExpr = { text: string, bindings: unknown[] }`; combinators for `binary/unary/ternary/call`; `DbVariable → ??`, `DbAtom → ?`.
- `where`: leaf `whereRaw(expr)`; `&&`→ grouped `andWhere`, `||`→ `orWhere`; keep Knex builder (don't drop to raw `select *`).
- `select`: `select({ alias: raw(...) })` per property; single shared path for object and scalar selectors.
- `aggregations`: `query.clone().clearSelect().select(raw('AGG(expr) as x'))`; `count(*)` special-case when no selector.
- `groupBy`: extend `parseGroupResult` to recognize `items.<agg>(...)` CallExpressions and return `{ key, aggs }`; engine emits `groupBy(key).select(key, ...aggs)`. Non-column keys (e.g. `Math.floor(age/10)`) → error with message until expression-group lands (tracked as follow-up).
- Tests: sqlite matrix mirroring `array.test.ts` + `group.test.ts` rows so parity is mechanical.

## Risks / Trade-offs

- SQL injection risk if identifiers interpolated — mitigated by `??`/`?` discipline + a test asserting no literal values in `toSQL().sql`.
- `CASE WHEN` booleans are ugly but preserve cross-dialect behavior; revisit with native bools later.
