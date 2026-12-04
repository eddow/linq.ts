# Design: interface-parity

## Context

See proposal.md Why. Current `QuerySource`/`SubQuerySource` in `packages/core/src/query.ts`, in-memory execution in `array.ts`, SQL lowering in `packages/knex/src/engine.ts` + `index.ts`. Expression parsing (`parse.ts`/`nodes.ts`) handles single-param lambdas; indexed `(x, i)` and collection-returning `selectMany` lambdas are not parsed. `Entry extends object` blocks scalar sequences.

## Goals / Non-Goals

**Goals:** additive API covering element/quantifier/set/flatten/generation/aggregate surface; one SQL statement per terminal where expressible, explicit reject otherwise; Array/Knex parity harness per capability.
**Non-Goals:** changing existing `join/groupBy/skip/take` semantics; `IEqualityComparer` custom comparers (defer — use key selectors + structural equality); full `IQueryable` expression-tree provider split.

## Decisions

- Overloads over options objects: `first(pred?)`, `firstOrDefault(pred?, dft?)` mirror C# arity; Array implements by generator scan, Knex by `LIMIT 1/2` probes. Alternative (single `firstOrNull`) rejected — breaks C# throw-symmetry tests.
- `single` uses `LIMIT 2` probe, not `COUNT(*)`: distinguishes 0/1/>1 without full scan.
- `last` = reversed current ordering + `LIMIT 1`; unordered `last` rejects on Knex (no deterministic row) but works on Array.
- Set ops map to SQL set ops (`UNION` dedup, `UNION ALL` for `concat`, `INTERSECT`, `EXCEPT`); `*By` variants lower to `SELECT DISTINCT ON(key)/GROUP BY key` subquery then join back. Alternative client-side dedup rejected — breaks single-statement parity assertions.
- `selectMany` over SQL only for table-valued inners (join-backed); nested in-memory arrays reject explicitly on Knex.
- `groupJoin` = `LEFT JOIN + GROUP BY` single statement; `group` param compiles to same `AggIR` path as `groupBy` items.
- Relax generic to `Entry` (not `extends object`) on `QuerySource`/`from`; Knex `select` of scalars projects single aliased column.
- Indexed lambdas: extend `parseOneParamLambda` to `parseUpToTwoParamLambda`, index only valid post-ordering (document `ROW_NUMBER()` vs reject per dialect).

## Risks / Trade-offs

- [SQL dialect variance: `EXCEPT`/`INTERSECT`/`ROW_NUMBER` differ sqlite/pg/mysql] → Mitigation: sqlite-first, dialect matrix in docs, explicit unsupported errors.
- [Set-op column shape mismatch] → Mitigation: require identical projected keys, throw otherwise.
- [Breaking custom providers: new abstract members] → Mitigation: `BaseQuerySource` default throw with migration note; minor version bump.
