# Design: array-laziness

## Context

See proposal.md. `ArraySubQuerySource` holds `source:Input[]` + `orders/skipCount/takeCount/distinctFlag`; `where/select` call `realized()` eagerly. `BaseQuerySource` contract needs no change. Analysis gate: benchmark before rewrite.

## Goals / Non-Goals

**Goals:** zero-work-until-terminal, early exit, re-enumerability, exactly-once operator application.
**Non-Goals:** async iteration, parallel evaluation, changing documented `order→skip→take→distinct` order.

## Decisions

- Pipeline as generator chain over `Iterable<Input>` root: `where` yields matches, `select` yields mapped, `skip/take` count while pulling, `distinct` holds `Set<stableKey>` while pulling, `orderBy` buffers+sorts (unavoidable), `join` builds inner hash once per enumeration, `groupBy` consumes fully then yields groups. Alternative (keep arrays + dirty-flag pending list) rejected — same bugs recur.
- `orderBy` resets chain, `thenBy` appends — same API, stages replace stored `orders` list consumed at pull time.
- `select` MUST carry forward pending order/skip/take/distinct as upstream stages, not reset them (fixes current reset vs double-apply asymmetry: today `where` keeps + reapplies, `select` drops).
- Terminals: `toArray` drains, `first` pulls 1, `take(n)` caps pull, `count(any)` early-exits on first match, `all` early-exits on first failure, `aggregate` folds while pulling.
- Fast paths (documented, optional): `count()` without predicate → length without pull when no pending stages; `first()` on empty-pending → `source[0]`.
- Re-enumerability: stages hold root `Iterable` reference, no memoization; mutations visible on next pull (C# parity).

## Risks / Trade-offs

- [Generator overhead on tiny arrays (~10 rows) may erase gains] → Mitigation: benchmark gate 1k/100k; keep eager path if <2x or predicate-count unchanged for common chains.
- [`orderBy.first()` still O(n log n)] → Mitigation: document; optional min-tracking fast path for single-key `first`/`last` without `skip/take`.
- [Infinite sequences hang `orderBy/distinct/count`] → Mitigation: document non-termination like C#; out of scope to guard.
