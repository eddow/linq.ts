# Design: knex-laziness

## Context

See proposal.md. `KnexQueryState { query, tableName, orders, skipCount, takeCount, distinctFlag, joinCount }`; `cloneWith` defers correctly. `engine.ts toKnexExpr/toKnexJoin/toKnexGroupBy` assume single-depth `outerAlias=tableName, innerAlias=__jN`.

## Goals / Non-Goals

**Goals:** streaming + subquery composition + plan inspection, each shippable alone.
**Non-Goals:** changing emitted SQL for existing operators; cross-dialect cursor unification beyond knex `.stream()`.

## Decisions

- (a) Streaming: implement `[Symbol.asyncIterator]` via `query.stream()` node stream wrapped as `AsyncGenerator` with `postProcessKnexQuery` row-mapping per chunk; `break` calls `stream.destroy()`. Keep `toArray` as drain-stream for uniformity. Alternative (pagination-by-take) rejected — misses concurrent mutations, N+1 statements.
- (b) Subqueries: generalize state from `tableName:string` root to `root: { kind:'table',name } | { kind:'subquery', query, alias }`; join inner = `innerSource.state.query.clone().as(nextJoinAlias)` embedded via `joinRaw('... ?? as ?? ...', [rawSubquery, alias])` or `knex.from(subquery.as(alias))`. Scope becomes a stack `aliasPath[]`; `__outer.N` resolves against depth. `tableName` kept as display alias for root.
- (c) Diagnostics: `toSQL()` = `state.query.toSQL()` post-processed (native `toSQL` already parameterized); `toQueryPlan()` returns single-element list today, multi-element once (b) nests CTEs. Statement-budget table lives in `docs/prov-knex.md`.
- Ship order: (c) → (a) → (b); (c) pins current single-statement guarantees before (a)/(b) risk them.

## Risks / Trade-offs

- [sqlite `.stream()` backpressure differences vs pg] → Mitigation: integration test on sqlite + documented pg notes; batch-size option.
- [Subquery alias collisions at depth ≥2] → Mitigation: monotonic `__jN` + `__sqN` counters in state; collision test with 3-deep join.
- [Knex `toSQL` dialect quoting in assertions] → Mitigation: assert lowercase-contains (`limit`, `join`, `count(case when`), not exact SQL.
