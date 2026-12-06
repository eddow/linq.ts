# Tasks

## 1. Scaffolding

- [x] 1.1 Create `packages/idb` (`package.json` private, `tsdown` build, `fake-indexeddb` devDep, `src/index.ts` re-exports) and verify `pnpm --filter @linq.ts/idb build` succeeds
- [x] 1.2 Add `packages/idb` README (browser usage, schema declaration, Node polyfill note) and verify the documented import snippet typechecks

## 2. Core provider

- [x] 2.1 Implement `IndexedDbQueryProvider` + `IndexedDbQuerySource` deferred op-list state (`from(storeName)` clones per operator, no I/O) and verify composing without a terminal opens no transaction (spy on `indexedDB.open`)
- [x] 2.2 Implement key-range extraction (`&&` of equality/range on keyPath/index → `IDBKeyRange` + `index()` cursor) with full-scan fallback and verify via cursor-open spy test (range case uses `only`/`bound`, non-indexed case scans)
- [x] 2.3 Implement terminal execution (`toArray`, cursor `Symbol.asyncIterator` with early-break abort, `orderBy/skip/take` client-side) and verify streaming test reads only `take(n)` records on early break
- [x] 2.4 Implement aggregates/materializers/element-access parity (`count/sum/avg/min/max/any/all/contains/first/single/last/elementAt/toDictionary/toLookup/toHashSet`, `InvalidOperationException` + `stableKey` semantics) and verify parity tests vs in-memory seed pass
- [x] 2.5 Implement set-ops and joins/groupBy client-side (inner materialised first) and verify parity tests vs in-memory seed pass

## 3. Writes and robustness

- [x] 3.1 Implement `IndexedDbCrudTarget` (`insert/update/patch/delete` via `readwrite`, keyPath preserved) with explicit multi-store rejection and verify insert→query round-trip plus rejection tests pass
- [x] 3.2 Implement schema declaration + `onupgradeneeded` creation and missing-store/index explicit errors and verify tests for both paths pass
- [x] 3.3 Implement missing-`indexedDB`-global explicit error and verify bare-Node test throws the documented message

## 4. Integration

- [x] 4.1 Wire `fake-indexeddb` test setup, full mocha suite for `packages/idb`, and `pnpm check:publish` fence compliance and verify `pnpm --filter @linq.ts/idb test` and `pnpm check:publish` pass
- [x] 4.2 Add cross-provider parity fixture (shared seed vs `from`/`mem`/`knex-sqlite` where applicable) and verify the parity suite passes in CI
