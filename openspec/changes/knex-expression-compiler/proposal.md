# Proposal: knex-expression-compiler

## Why

Remote queries only work for demos: `where` handles only `Variable OP Literal` plus `&&/||`/`startsWith`/`endsWith`/`contains`, `select` handles only column refs + `UPPER/LOWER` + single arithmetic, and `sum/avg/min/max` stringify a `DbValue` object (`"[object Object] as sum"`) so aggregations are broken. Nested expressions, `!`, `isNull`, column-vs-column compares, template-string concat, and `groupBy` aggregations all throw `Unsupported predicate/selector structure`.

## What Changes

- Add a total `DbValue → Knex/SQL` expression compiler (`toKnexExpr`/identifier helper) covering comparison, arithmetic (`+ - * / %`), boolean (`&& || !`), string ops (`toUpperCase/toLowerCase/startsWith/endsWith/contains/concat/replace/substring/trim/length/indexOf/like`), null checks, `??`/`?:`.
- Rewrite `toKnexWhere` to emit parameterized `where`/`whereRaw` for arbitrary expression trees (including nested and column-vs-column).
- Rewrite `toKnexSelect` to emit column / raw-expression aliases for arbitrary projections.
- Fix `count/sum/avg/min/max` to compile the selector expression instead of interpolating the object.
- Implement `groupBy` aggregation translation: parse `items.count()/sum()/avg()/min()/max()` in the result selector and emit `GROUP BY` + aggregate selects; error clearly on unsupported keys.

## Capabilities

### New Capabilities
- `remote-expression-compiler`: Total translation of the `DbValue` AST to parameterized Knex/SQL for where/select/order/aggregation contexts.

### Modified Capabilities
- None (no existing specs yet; behavior deltas captured in the new capability).

## Impact

- Code: `packages/prov-knex/src/engine.ts` (major), `packages/prov-knex/src/index.ts` (aggregation paths), `packages/core/src/parse.ts` (group-result agg capture if needed).
- Tests: extend `packages/prov-knex/tests/` with nested-where, expression-select, aggregation, groupBy-agg matrices on sqlite.
- No `QuerySource` API change.
