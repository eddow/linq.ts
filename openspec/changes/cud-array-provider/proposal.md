# Proposal: CUD Array provider (`cud-array-provider`)

## Why

`packages/core/src/cud.ts` defines the full CUD surface (`TableSource`, `CUD`, `Database`, `EditSession`, `ACud`/`ATableSource`/`ADatabase`/`AEditSession`) but no provider implements it. The Array provider (`packages/core/src/array.ts`) is still read-only (`ArrayQuerySource`/`ArraySubQuerySource`). This change wires the spec to the in-memory provider so every `lib/db` handle (`users`, `orders`, …) gets `t.insert/t.update/t.delete/t.upsert` for free, with transactions as staged-copy commit/rollback.

Blocks: core review fixes in `cud.ts` (§Impact) — `Database.from(root: never)` is currently uncallable and `WriteOpts.forceUnique` is documented but never enforced.

## What Changes

- New `ArrayDatabase extends ADatabase` holding the store object + `from(tableName)` returning a root-only `ArrayTableSource`.
- New `ArrayTableSource extends ATableSource` (root; `handle` = live `Entry[]` ref; `where()/select()/…` return plain `ArrayQuerySource`, never another table).
- `doInsert/doUpdate/doDelete/doUpsert` over the live array: Example-vs-Predicate discrimination via `isExample`, `{}` guard via `assertSelectionAllowed` (already central), new central `matchesExample` helper to avoid Array/Knex divergence on `undefined=ignore / null=IS NULL`.
- Central `forceUnique` enforcement (0 or >1 affected ⇒ throw) — implemented once in `ACud` or a shared helper, not per verb.
- `ArrayEditSession extends AEditSession` with staged-copy isolation (`commit` swaps, `rollback` discards).
- Parity tests `packages/core/tests/cud-array.test.ts` mirroring the future Knex suite.

## Capabilities

### New Capabilities
- `cud-array`: in-memory CUD tables, Example/Predicate selection, Updater/Upserter merge semantics, `returning` + `allowFullTable` + `forceUnique`, staged-copy transactions.

### Modified Capabilities
- None (purely additive; read path untouched).

## Impact

- Code: `packages/core/src/cud.ts` (P0 fixes: callable `from` signature, `forceUnique` enforcement, `matchesExample`/`toPredicate` helper), `packages/core/src/array.ts` (+ re-export through `index.ts`/`provide.ts`), new tests.
- NOT breaking: query pipeline unchanged; `ArrayQuerySource` keeps its current constructor.
- Depends on / parallels: `cud-knex-provider` (same `cud.ts` fixes, mirrored test matrix).
