# Proposal

## Why

`DirectQuerySource` already iterates `Iterable<Entry>` internally, but every public entry point types its root and its `other` side as `Entry[]`. `Set` and read-only generator roots are rejected type-wise (and crash at runtime via `.toArray()` dispatch), and one-shot vs re-iterable roots have no contract. Set combinators also always snapshot their inner side even when it exposes O(1) `has`.

## What Changes

- Widen in-memory query roots from `Entry[]` to `Iterable<Entry>` (minus `string`): `from()`, provider `from()`, `concat/union/intersect/except (+By)`, `zip/join/groupJoin/selectMany` `other` params.
- Rename-internal delivery stays `DirectQuerySource` (name churn handled by owner); add `MemSyncQuerySource<Entry, TRoot>` root-brand alias so CUD can later discriminate r-o (`Iterable`) vs r-w (`Entry[] | Set`) without touching CUD now.
- Add opt-in membership fast path: r-o roots MAY expose `has(entry): boolean`; set ops probe it before snapshotting.
- Make `range/repeat/empty` re-iterable lazy roots (fresh iterator per pull, zero alloc); user one-shot generators keep C# one-shot semantics.
- Reject `string` roots explicitly at `from()`.

## Capabilities

### New Capabilities

- `mem-iterable-roots`: in-memory query over any read-only iterable root with membership fast path.

### Modified Capabilities

- `query-set-operations`: `other` sides accept `Iterable<Entry>`; membership fast path when available.
- `query-generation-aggregates`: `range/repeat/empty` are re-iterable lazy roots.
- `query-materialization`: `from()` accepts `Set`/generator roots; one-shot semantics documented.

## Impact

- `packages/core/src/array.ts` + `query.ts` signatures only; no pipeline rework (stages already `Iterable`-based).
- Knex untouched (its `from()` is table-bound; `Iterable` `other` sides materialize as today via widened `toRows`).
- CUD explicitly out of scope — no `cud.ts`, no `cud-array-provider`/`cud-knex-provider` changes.
