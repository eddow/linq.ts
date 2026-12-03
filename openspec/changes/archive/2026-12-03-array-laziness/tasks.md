# Tasks

## 1. Gain analysis (gate)

- [x] 1.1 Benchmark eager vs generator prototype on 1k/100k rows for `where.take(1)`, `orderBy.first()`, chained `select` and verify predicate-call counts + timings recorded in change notes
- [x] 1.2 Reproduce double-apply (`orderBy.skip.where` → `[C,D]` vs expected `[B,C,D]`) and `select` state-drop on current tree and verify failing characterization tests committed
- [x] 1.3 Decide implement-full-generators vs fix-only-double-apply based on 2x-gain threshold and verify decision recorded with numbers

## 2. Deferred pipeline (only if gate passes)

- [x] 2.1 Rewrite `ArraySubQuerySource` as `Iterable` generator stages carrying pending ops and verify existing `array/query/groupBy.test.ts` pass unchanged
- [x] 2.2 Add short-circuit terminals (`first/take/any/all/count(pred)`) with pull-counting tests and verify predicate invoked minimally
- [x] 2.3 Add re-enumerability + single-application tests (`skip.where`, `skip.select`, mutate-root-re-pull) and verify full `pnpm test` green
