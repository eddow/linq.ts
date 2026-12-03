# Tasks: query-language-parity

## 1. Paging and ordering

- [ ] 1.1 Add `skip/take/distinct/thenBy/thenByDescending` to `QuerySource`/`SubQuerySource`/`BaseQuerySource` + Array impl and verify Array paging/ordering tests pass
- [ ] 1.2 Implement Knex `limit/offset/distinct/order-chain` and verify sqlite parity with Array on the same dataset

## 2. Joins

- [ ] 2.1 Add `join` (inner+left) to core interfaces + Array hash-join and verify join unit tests pass
- [ ] 2.2 Implement Knex `join/leftJoin` with aliasing via `toKnexExpr` keys and verify sqlite join parity tests pass

## 3. GroupBy subqueries and harness

- [ ] 3.1 Finish `parseGroupResult` items-agg IR (`count/sum/avg/min/max`, `where`-filtered) and verify parser unit tests pass
- [ ] 3.2 Lower IR to `GROUP BY` + aggregates (incl. expression keys) in Knex and verify sqlite groupBy parity with Array
- [ ] 3.3 Add shared Array-vs-sqlite parity harness + docs and verify full parity suite is green
