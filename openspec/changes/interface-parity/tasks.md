# Tasks

## 1. Element accessors

- [ ] 1.1 Extend `QuerySource`/`SubQuerySource`/`BaseQuerySource` with first/single/last/elementAt families incl. predicate overloads and verify `tsc --noEmit` passes
- [ ] 1.2 Implement Array short-circuiting scan (throw on empty/single-violation/out-of-range) and verify new `element.test.ts` passes
- [ ] 1.3 Lower Knex to LIMIT 1/2 + reversed-order last probes and verify one-statement `executedQueries` parity tests pass

## 2. Quantifiers

- [ ] 2.1 Add `any/all/contains/sequenceEqual` to interfaces + Array via early-exit scan and verify quantifier tests pass
- [ ] 2.2 Lower Knex `any` to EXISTS/LIMIT-1, `all` to negated probe, `contains` to EXISTS and verify single-statement parity
- [ ] 2.3 Document `sequenceEqual` two-probe strategy in `docs/prov-knex.md` and verify documented queries run as written

## 3. Set operations + windows

- [ ] 3.1 Add concat/union/intersect/except (+By), distinctBy, reverse/append/prepend/skipWhile/takeWhile/skipLast/takeLast/chunk/zip + indexed where/select to Array and verify setops tests pass
- [ ] 3.2 Lower Knex set ops to UNION/INTERSECT/EXCEPT (+By via GROUP BY subquery) and verify parity tests assert emitted SQL
- [ ] 3.3 Specify skipWhile/takeWhile/indexed-select SQL strategy (window fn vs explicit reject) and verify Array/Knex agree or reject identically

## 4. SelectMany + GroupJoin + generation + aggregates

- [ ] 4.1 Implement `selectMany`/`groupJoin` on Array with lazy group subqueries and verify groupjoin tests pass
- [ ] 4.2 Lower Knex groupJoin to LEFT JOIN + GROUP BY reusing AggIR path and verify one-statement parity
- [ ] 4.3 Add `range/repeat/empty`, `aggregate/aggregateBy/longCount`, parameterless + `minBy/maxBy` on both providers and verify generation-aggregate parity tests pass
- [ ] 4.4 Relax `Input extends object` to scalars, update docs operator tables, and verify full `pnpm build && pnpm test` green
