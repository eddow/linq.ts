# Tasks

## 1. Root widening

- [x] 1.1 Widen `from()` (free fn, `ArrayQueryProvider`, `QueryProvider`) to `Iterable<Entry>` with `string` rejection, verified by `tsc --noEmit` + throw test for `from("abc")`.
- [x] 1.2 Add `[Symbol.iterator]()` to `DirectQuerySource` delegating to `execute()`, verified by `for..of` over a chained query and `from(query)` composition test.
- [x] 1.3 Introduce `MemSyncQuerySource<Entry, TRoot>` brand alias (`RoMemSource`/`RwMemSource`) with `rootRef: TRoot` getter, verified by type-assignment test (existing code compiles unchanged).

## 2. Other-side widening (intersect as template)

- [x] 2.1 Replace `materializeOthers` with `toRows(other: SyncQuerySource | Iterable)` (`toArray`-first dispatch, then `Array.isArray`, then spread), verified by unit tests over `Set`/generator `other`.
- [x] 2.2 Widen `intersect/intersectBy` to `Iterable` + lazy generator body + `has` probe, verified by `outer.intersect(new Set(inner))` and `outer.intersect(gen)` parity tests.
- [x] 2.3 Apply the same widening to `union/unionBy/except/exceptBy/concat/zip/join/groupJoin/selectMany`, keeping `concat` fully lazy, verified by the set-ops suite passing with `Set`/`generator` variants.

## 3. Generation roots + membership probe

- [x] 3.1 Reimplement `range/repeat/empty` as re-iterable lazy `Iterable` objects (fresh iterator per pull), verified by double-pull test and `range(1,10).skip(2).take(3)` === `[3,4,5]`.
- [x] 3.2 Add `Set.size` fast path in `rootLength()` and `has`-probe path in set ops, verified by `count()` over `Set` root without iteration and probe-hit test.
- [x] 3.3 Add one-shot documentation + `isOneShot` test helper coverage (second pull `[]`), verified by generator-root double-terminal test.

## 3b. DB-side generation roots (Knex)

- [x] 3b.1 Lower Knex `range` to a single recursive-CTE statement (`WITH RECURSIVE __r AS (SELECT ? AS value UNION ALL ...) SELECT value FROM __r`, `scalarMode`), verified by one-statement `WITH RECURSIVE` + `LIMIT` assertion.
- [x] 3b.2 Lower Knex `repeat` to selecting the bound literal once per counter row (same CTE, `count === 0` → `WHERE 1 = 0`), verified by one-statement assertion.
- [x] 3b.3 Lower Knex `empty` to `SELECT 1 AS value WHERE 1 = 0`, verified by one-statement `1 = 0` assertion.

## 4. Integration

- [x] 4.1 Run `pnpm build && pnpm test` green with no `cud.ts` diff, verified by `git status --porcelain packages/core/src/cud*.ts` clean.
