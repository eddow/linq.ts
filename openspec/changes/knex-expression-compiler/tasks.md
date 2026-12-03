# Tasks: knex-expression-compiler

## 1. Expression core

- [ ] 1.1 Implement `toKnexExpr(DbValue) → { text, bindings }` for comparison/arithmetic/boolean/string/null/`??`/`?:` and verify unit tests assert exact SQL + bindings
- [ ] 1.2 Rewrite `toKnexWhere` on top of `toKnexExpr` (nested, column-vs-column) and verify sqlite where-matrix matches Array results

## 2. Projection and ordering

- [ ] 2.1 Rewrite `toKnexSelect`/`toKnexOrderBy` on `toKnexExpr` with aliasing and verify projection tests (UPPER/LOWER/arithmetic/CASE) pass on sqlite
- [ ] 2.2 Add template-string and `+` concat coverage and verify `concat`/`greeting` tests pass remotely

## 3. Aggregations and grouping

- [ ] 3.1 Fix `count/sum/avg/min/max` to compile selectors via `toKnexExpr` and verify no `[object Object]` in SQL plus sqlite agg tests pass
- [ ] 3.2 Extend `parseGroupResult` to capture `items.count/sum/avg/min/max` calls and verify groupBy-agg sqlite tests match Array output
- [ ] 3.3 Document unsupported keys/expressions with explicit errors and verify error-path tests assert messages

## 4. Query accounting (test instrumentation)

- [x] 4.1 Record every sqlite statement via Knex `query` event (`executedQueries` in `tests/provider.ts` with `clearQueries()` helper) and verify `queries.test.ts` asserts exhaustive list
- [ ] 4.2 Assert 1:1 statement accounting for each new compiler test (where/select/agg/groupBy) and verify no hidden queries or N+1
- [ ] 4.3 Assert no literal values in recorded SQL for parameterized paths and verify injection-safety test passes
