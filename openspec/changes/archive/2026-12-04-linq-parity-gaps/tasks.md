# Tasks

## 1. Interfaces (`query.ts`)

- [x] 1.1 Change `defaultIfEmpty` to `defaultIfEmpty(dft?: Input): QuerySource<Input>` (+ `SubQuerySource` sync) and add `average/toDictionary/toLookup/toHashSet/toList/cast/ofType/countBy/order/orderDescending` + optional `comparer` on `distinctBy/unionBy/intersectBy/exceptBy/groupBy/aggregateBy`, verified by `tsc --noEmit` on `packages/core`.
- [x] 1.2 Add `BaseQuerySource` defaults for `average` (forward to `avg`), `toList` (forward to `toArray`), `order/orderDescending` (via `orderByInternal(x=>x)`), verified by typecheck.

## 2. Array provider (`array.ts`)

- [x] 2.1 Implement `defaultIfEmpty` lazy op + `average/countBy/toDictionary/toLookup/toHashSet/toList/cast/ofType/order` and `comparer`-aware keyed ops, verified by new `packages/core/tests/parity-gaps.test.ts` covering each spec scenario.
- [x] 2.2 Switch empty `min/max/avg` from `?? 0` to `throwEmpty`, verified by empty-sequence throw tests.

## 3. Knex provider (`knex/src/index.ts`)

- [x] 3.1 Implement `defaultIfEmpty` probe flag, `average/countBy/toDictionary/toLookup/toHashSet/toList/order` (single-statement where expressible, `toArray()`-then-group otherwise), verified by `packages/knex/tests/parity-gaps.test.ts` on sqlite.
- [x] 3.2 Reject `comparer` and non-translatable `ofType` guards with explicit unsupported errors, verified by throw-message tests.
- [x] 3.3 Throw `InvalidOperationException` on empty `min/max/average` (null aggregate result), verified by empty-table tests.

## 4. Docs and codemod

- [x] 4.1 Update `defaultIfEmpty` call sites in tests/docs (`array.test.ts` fallback test) to chainable form and verify `pnpm test` passes.
- [x] 4.2 Run `openspec validate --change linq-parity-gaps --strict` and verify zero errors.
