# Proposal: linq-parity-gaps

## Why

PARITY-GAPS review found `linq.ts` covers ~45/60 `System.Linq.Enumerable` operators by name but diverges on overloads and semantics: `defaultIfEmpty` returns a scalar instead of a chainable sequence, `Average`/`ToDictionary`/`ToLookup`/`CountBy`/`Cast`/`OfType` are missing, empty `min/max/avg` return `0` instead of throwing, `.order()` natural ordering is missing, and no `IEqualityComparer` escape hatch exists. These are the highest-value gaps for C# developers adopting the library.

## What Changes

- **BREAKING**: `defaultIfEmpty(dft?)` returns `QuerySource<Entry>` (chainable sequence) instead of `Promise<Entry>`; empty sequence yields `[dft]` or `[]`.
- Add materializers `toDictionary(keySel, elementSel?)`, `toLookup(keySel, elementSel?)`, `toHashSet()`, `toList()` on `QuerySource` + `SubQuerySource`.
- Add `average(selector?)` alias for `avg`; add `countBy(keySel)` shortcut.
- Add `cast/map` + `ofType(typeGuard)` for type filter/cast (Array full; Knex documents unsupported).
- Add `order()` / `orderDescending()` natural-order helpers (equiv. `orderBy(x => x)`).
- Add optional key-comparer param `comparer?: (a: Key, b: Key) => boolean` on `distinctBy/unionBy/intersectBy/exceptBy/groupBy` (Array honors it; Knex rejects non-column keys as today).
- Align empty-sequence `min/max/average` to throw `InvalidOperationException` behind compat (default new behavior; document migration from `0`).

## Capabilities

### New Capabilities

- `query-materializers`: `toDictionary/toLookup/toHashSet/toList/countBy/cast/ofType` terminal + grouping materializers.
- `query-natural-order`: `order()/orderDescending()` convenience ordering without a selector.

### Modified Capabilities

- `query-materialization`: `defaultIfEmpty` becomes chainable sequence operator.
- `query-aggregations`: `average` alias; empty `min/max/average` throw parity; `countBy` aggregate shortcut semantics.
- `query-set-operations`: optional `comparer` on `distinctBy/*By` keyed set ops.
- `query-paging-ordering`: natural-order `order()` delegates to `orderBy(x=>x)`.

## Impact

- Affected code: `packages/core/src/query.ts` (interfaces + `BaseQuerySource`), `packages/core/src/array.ts` (`ArraySubQuerySource` + `ArrayQuerySource`), `packages/knex/src/index.ts` (`KnexQuerySource` + client-rows fallback), `packages/core/src/provide.ts` re-exports.
- **BREAKING** `defaultIfEmpty` call sites (`array.test.ts`, `query-materialization/spec.md` scenario) update from `await q.defaultIfEmpty(x)` to `await q.defaultIfEmpty(x).toArray()/first()`.
- No new dependencies; Knex SQL stays single-statement where expressible, explicit throw otherwise.
