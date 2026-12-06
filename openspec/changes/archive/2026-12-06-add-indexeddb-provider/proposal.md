# Proposal

## Why

`TODO.md` lists IndexedDB as a wanted target, and today linq.ts only runs in-memory or on server-side SQL (Knex). Browser apps with offline-first data (object stores) cannot reuse the same `where/select/orderBy/groupBy/join` surface — they hand-roll cursor loops and key-range logic per query.

## What Changes

- Add `packages/idb` (`@linq.ts/idb`, browser-first, no runtime deps): `IndexedDbQueryProvider` + `IndexedDbQuerySource` implementing `QuerySource<Entry>` from `@linq.ts/core`.
- Root queries at an object store: `provider.from<User>('users')` opens a readonly transaction and streams via cursor; full operator parity attempted client-side after minimal key-range pushdown.
- Key-range pushdown: equality/range predicates on the store's `keyPath` or a declared index use `IDBKeyRange` (`only/bound/lowerBound/upperBound`) + `index()` cursor; everything else filters/sorts/projects client-side with the same lambda→`DbValue` parsers as Knex (`@linq.ts/core/provide`).
- Deferred execution: operators clone state (no I/O); terminals (`toArray`, `first`, `count`, aggregates, `toDictionary`, …) open a transaction and execute; `Symbol.asyncIterator` streams row-by-row without buffering.
- Writes: CUD (`insert/update/patch/delete`) through `readwrite` transactions on the same store, reusing the `WriteTarget`/`CUD` shape; multi-store transactions and cross-store joins documented as client-side.
- Test story in Node via `fake-indexeddb` (devDependency only); runtime code references `globalThis.indexedDB` so no bundler polyfill ships to browsers.

## Capabilities

### New Capabilities

- `provider-indexeddb`: browser IndexedDB query provider — store-rooted deferred queries, IDBKeyRange pushdown, client-side fallback for the rest, cursor streaming, and store writes.

### Modified Capabilities

- None. Purely additive; `provider-knex`, `query-*`, and `cud-*` requirements are unchanged.

## Impact

- New `packages/idb` (source, tests, `tsdown` build, `fake-indexeddb` devDep); registered in `pnpm-workspace.yaml` glob (already `packages/*`) and root `check:publish` fence (must stay private or publishable per decision — default private like `knex` until API stabilises).
- No changes to `packages/core` or `packages/knex` runtime code (only reuses `provide` parsers + `stableKey` helpers).
- Browser constraint: requires `indexedDB` global; Node usage requires a polyfill (tests use `fake-indexeddb`).
