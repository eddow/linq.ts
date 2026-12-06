# Design

## Context

See proposal.md — Why. Current state: `packages/core` owns the `QuerySource`/`SyncQuerySource` shape plus lambda→`DbValue` parsers (`provide`); `packages/knex` shows the provider pattern (`KnexQuerySource` clones `KnexQueryState`, `KnexQueryProvider.from(table)`). IndexedDB has no query language — only key-range cursors per store/index inside short-lived transactions — so the provider is a pushdown-then-client-side design, closer to "cursor + in-memory pipeline" than to SQL lowering. Schema (db name, version, stores, keyPaths, index declarations) must be supplied up front because object stores/indexes can only be created in `onupgradeneeded`.

## Goals / Non-Goals

**Goals:**
- Same `QuerySource` surface as Knex over one object store; parity-verified against in-memory for the full operator matrix.
- Minimal native pushdown (key-range + index cursors) with correct client-side fallback for everything else.
- Browser-first with zero runtime deps; Node tests via `fake-indexeddb`.

**Non-Goals:**
- Cross-store joins/groupJoins pushed natively (client-side nested-loop over materialised inners, like Knex's in-memory inners).
- Multi-store atomic transactions, version-migration tooling beyond a declarative schema callback, and `lq` DSL changes (the DSL already desugars to these operators).

## Decisions

- **New `packages/idb` modelled on `packages/knex`**: `IndexedDbQueryProvider(dbConfig)` + `IndexedDbQuerySource<Entry>` holding a cloned op-list state (`where` DbValues, orders, skip/take, selects). Alternative (extend `core` with an IDB root) rejected — keeps browser-only code and `fake-indexeddb` devDep out of core, mirrors the knex package boundary.
- **Reuse `@linq.ts/core/provide` parsers, not raw lambdas**: `parsePredicate/parseObject/parseScalarLambda` → `DbValue` trees drive both key-range extraction and the client-side row pipeline. Alternative (re-parse per row with `new Function`) rejected — inconsistent semantics with Knex and slower per-row work.
- **Key-range extraction limited to `&&`-conjunctions of `==/===/>=/>/<=/<` on one keyPath/index field**: walk the `DbValue` tree; anything else (or `||`, method calls, multi-field ranges on different indexes) falls back to full scan + client filter. Rationale: IDB only supports one key range per cursor; over-eager pushdown risks wrong rows.
- **Client-side execution reuses in-memory semantics**: after the cursor yields candidate rows (or full scan), apply remaining ops through the same stage functions as `mem-linq` (filter/sort/project/set-ops/aggregates with `stableKey`). Joins materialise the inner side first (documented O(n·m)).
- **Writes reuse the `WriteTarget`/`CUD` shape**: `IndexedDbCrudTarget` opens `readwrite` transactions per call; single-store atomicity only. Multi-store rejected explicitly because IDB multi-store transactions need shared `IDBDatabase` scope the provider does not coordinate.
- **Schema declared at provider construction** (`{ dbName, version, stores: { name: { keyPath, autoIncrement?, indexes: [...] } } }`); `onupgradeneeded` creates missing stores/indexes. Alternative (auto-create on first write) rejected — IDB forbids store creation outside versionchange.
- **Private package until API stabilises** (`"private": true` like `@linq.ts/knex`): publish fence (`check:publish`) already enforces folder-as-channel; flip to public when parity tests pass.

## Risks / Trade-offs

- [Risk] Full-scan fallback on large stores is slow → Mitigation: document index declarations; key-range path covered by diagnostics test asserting `IDBKeyRange` usage via a cursor-open spy.
- [Risk] Transaction auto-commit if `await` happens mid-cursor → Mitigation: collect cursor rows within the `onsuccess` loop into an array promise before any `await` user code; streaming iterator pulls from the cursor event loop, never holding a transaction across microtasks that outlive it (open a new readonly transaction per `take` batch if needed — decided in implementation, tested by early-break test).
- [Risk] `fake-indexeddb` diverges from real browser IDB → Mitigation: keep pushdown surface minimal (only `only/bound/lowerBound/upperBound` + `index()`), which fake-indexeddb implements faithfully; note manual browser verification in tasks.
- [Risk] Schema version skew between provider config and user DB → Mitigation: explicit error when store/index missing at `from()` time, naming the expected schema entry.

## Migration Plan

Additive only: new package, no migration. Rollback = delete `packages/idb` + revert workspace/test wiring. No data migration (reads existing user databases matching the declared schema).

## Open Questions

None — schema-declaration shape and private-first publishing are recorded above as decisions; parity scope is fixed by the spec scenarios.
