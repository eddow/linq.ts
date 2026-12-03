# Proposal: knex-laziness

## Why

`KnexQuerySource` is half-deferred: chaining clones `Knex.QueryBuilder` (no SQL until terminal — good, asserted by single-statement `executedQueries` tests) but terminals always buffer: `toArray()` awaits all rows, iteration needs full materialization, `first()` is `limit(1)`-then-buffer, and composed subqueries (join of filtered/ordered/grouped inner, group-then-join) are rejected (`index.ts:128-146`). C# `IQueryable` streams and nests arbitrarily.

## What Changes

Split into three independently shippable specs:

- **(a) `knex-streaming`**: `AsyncIterable` + cursor streaming (`for await`, early `break` cancels the cursor), `first/single/last` via `LIMIT 1/2` probes without buffering the table.
- **(b) `knex-composable-subqueries`**: allow any `KnexQuerySource` (filtered/ordered/paged/joined/grouped) as join inner or set-op side by embedding `state.query.as(alias)` subqueries with outer/inner scope qualification; lift the plain-table-only restriction.
- **(c) `knex-deferred-diagnostics`**: expose deferred plan without executing: `toSQL()`/`toQueryPlan()` returning parameterized SQL + bindings, single-statement assertion helper for tests, documented statement-count budget per operator.

## Capabilities

### New Capabilities
- `knex-streaming`: async iteration, cursor cancel, LIMIT-probe terminals.
- `knex-composable-subqueries`: subquery-backed joins/set-ops/group-then-join.
- `knex-deferred-diagnostics`: inspectable deferred plan and statement budget.

### Modified Capabilities
- None (additive; existing single-statement guarantees stay).

## Impact

- Code: `packages/knex/src/index.ts` (async iterator, subquery aliasing), `engine.ts` (scope qualification across depth, `toSQL` rendering), tests `parity-*` + new `streaming.test.ts`, `subqueries.test.ts`.
- **NOT breaking**: `toArray():Promise` unchanged; streaming is additive.
- Cost: (a) days (knex `.stream()` + backpressure), (b) 1–2 weeks (scope/alias correctness across dialects), (c) hours. (b) is the only heavy one — needs `KnexQueryState.query: QueryBuilder` as first-class subquery, replacing `tableName:string` root assumption.
