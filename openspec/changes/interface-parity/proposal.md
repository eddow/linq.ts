# Proposal: interface-parity

## Why

`QuerySource` covers ~13 of 60+ `System.Linq.Enumerable` operators (where/select/order/skip/take/distinct/join/groupBy/count/sum/avg/min/max/first). Real LINQ code needs element accessors, quantifiers, set ops, `SelectMany`/`GroupJoin`, generation and extended aggregates. Without them users fall back to `toArray()` + native JS, breaking Knex parity.

## What Changes

- Add element accessors: `first(pred?)`, `firstOrDefault(pred?,dft?)`, `single(pred?)`, `singleOrDefault(pred?,dft?)`, `last(pred?)`, `lastOrDefault(pred?,dft?)`, `elementAt(i)`, `elementAtOrDefault(i,dft?)`, `single` family throws on cardinality violation mirroring C#.
- Add quantifiers + membership: `any(pred?)`, `all(pred)`, `contains(value)`, `sequenceEqual(other)`.
- Add set/paging extras: `concat(other)`, `union/intersect/except(other)` + `...By(keySel)` variants, `reverse()`, `append/prepend(x)`, `skipWhile/takeWhile(pred)`, `skipLast/takeLast(n)`, `chunk(n)`, `zip(other,sel)`, indexed `where((x,i)=>...)` / `select((x,i)=>...)`.
- Add flattening + hierarchical join: `selectMany(sel)`, `groupJoin(inner,outerKey,innerKey,result)` returning group subqueries; keep existing `join` as flat inner/left.
- Add generation + extended aggregates: static `range(start,count)`, `repeat(x,n)`, `empty()` on provider/`from`; `aggregate(seed,func,resultSel?)`, `aggregateBy(keySel,seed,func)`, `longCount`, `sum/avg/min/max` parameterless-on-numbers + nullable semantics, `minBy/maxBy(keySel)`.
- Relax `Input extends object` to `Input` (scalars) where compatible; keep `select` object-projection path for Knex.
- **BREAKING** (additive, minor): `QuerySource`/`SubQuerySource`/`BaseQuerySource` grow abstract members; `first()` gains optional predicate overload.

## Capabilities

### New Capabilities
- `query-element-access`: first/single/last/elementAt families with predicate + default overloads and C# throw semantics.
- `query-quantifiers`: any/all/contains/sequenceEqual.
- `query-set-operations`: concat/union/intersect/except (+By), reverse/append/prepend/skipWhile/takeWhile/skipLast/takeLast/chunk/zip + indexed where/select.
- `query-selectmany-groupjoin`: selectMany flattening and groupJoin hierarchical join.
- `query-generation-aggregates`: range/repeat/empty + aggregate/aggregateBy/longCount/minBy/maxBy and nullable aggregate semantics.

### Modified Capabilities
- None (purely additive; existing requirement texts unchanged).

## Impact

- Code: `packages/core/src/query.ts`, `array.ts`, `parse.ts`, `nodes.ts` (indexed lambdas, selectMany/groupJoin parsing), `packages/knex/src/engine.ts`, `index.ts` (EXISTS/LIMIT-1/UNION/EXCEPT/subquery lowering).
- Tests: new `packages/core/tests/element.test.ts`, `quantifiers.test.ts`, `setops.test.ts`, parity tests in `packages/knex/tests/parity-*`.
- Docs: `docs/core.md`, `docs/prov-knex.md` operator tables.
- Depends on `array-laziness` analysis for short-circuit semantics and `knex-laziness` for streaming `first/single/last`.
