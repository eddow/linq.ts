# Tasks

## 1. Deferred diagnostics (ship first, pins guarantees)

- [ ] 1.1 Add `toSQL()/toQueryPlan()` returning parameterized SQL without executing and verify `executedQueries` stays empty in new diagnostics test
- [ ] 1.2 Document per-operator statement budgets in `docs/prov-knex.md` and verify budget assertions added to existing parity tests

## 2. Streaming

- [ ] 2.1 Implement `Symbol.asyncIterator` via driver cursor stream with row post-processing and verify `for await...break` closes cursor without full fetch
- [ ] 2.2 Reimplement `first/single/last/any` as LIMIT 1/2 + EXISTS probes and verify at-most-2-rows driver behavior in streaming tests

## 3. Composable subqueries

- [ ] 3.1 Generalize `KnexQueryState` root from `tableName` to table|subquery with alias stack and verify existing join/group tests still emit identical SQL
- [ ] 3.2 Accept filtered/ordered/paged/joined/grouped inners via aliased subquery embedding and verify join-of-filtered-inner parity test passes in one statement
- [ ] 3.3 Support group-then-join + set-op composition via nested subqueries and verify full `pnpm build && pnpm test` green with budget assertions
