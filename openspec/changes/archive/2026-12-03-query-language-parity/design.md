# Design: query-language-parity

## Context

`QuerySource` has single-key `orderBy` only, no pagination/distinct/join. `parseGroupResult` ignores `items` (commented code). Array `groupBy` uses JS `Map` (works); Knex path only `GROUP BY column`. Depends on `revive-stabilize` (green) + `knex-expression-compiler` (`toKnexExpr` reuse).

## Goals / Non-Goals

**Goals:**
- Additive API with identical Array/Knex semantics, verified by a shared parity harness.
- Expression group keys + join keys reuse `toKnexExpr`.

**Non-Goals:**
- Right/full outer join, cross join, nested subquery `from`, JSON aggregation dialects.

## Decisions

- API: `skip(n): Self`, `take(n): Self`, `distinct(): Self`, `thenBy/thenByDescending` accumulating an order list internally (single `orderBy` resets the list). `join<Outer,Key,Res>(inner: QuerySource<Outer>|table, outerKey, innerKey, result, mode='inner'|'left')`.
- Array: `skip/take` via slice after ordering; `distinct` via structural hash (`JSON.stringify` with sorted keys); `thenBy` stable chained comparator; `join` via hash lookup (inner) / null-extended (left).
- Knex: `offset/limit/distinct/orderBy-chain`; `join` via `join`/`leftJoin` with aliased tables to avoid column collisions; group keys via `toKnexExpr` in `groupBy` + select.
- `parseGroupResult`: parse `items.<agg>([lambda])` and `items.where(...).<agg>` chains into `{ agg, arg, filter }` IR; engine lowers to `COUNT/SUM/AVG/MIN/MAX([DISTINCT] expr) FILTER or CASE` per dialect (sqlite: `CASE`).
- Parity harness: `packages/core/tests/parity.fixture.ts` dataset + runner executing each case against Array and sqlite-Knex and diffing.

## Risks / Trade-offs

- Interface growth breaks third-party providers — acceptable pre-1.0; abstract members throw helpful `not implemented` by default where possible.
- `distinct` on objects is value-based; document JSON-normalization limits (key order, floats).
