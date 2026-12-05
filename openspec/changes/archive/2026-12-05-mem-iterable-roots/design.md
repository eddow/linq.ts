# Design: mem-iterable-roots

## Context

`DirectQuerySource` (`packages/core/src/array.ts`) already stores `root: Iterable<Entry>` and every `*Stage` pulls `Iterable`. Only the typed boundaries assume `Entry[]`. See proposal.md for why and `specs/*/spec.md` for the behavior contract.

## Goals / Non-Goals

- Goals: widen roots + `other` sides to `Iterable` (minus `string`), re-iterable `range/repeat/empty`, opt-in `has` fast path, root-brand alias for future CUD discrimination.
- Non-Goals: CUD (`cud.ts` untouched), Knex roots (table-bound), memoizing one-shot generators, `range`+`where` pushdown fusion.

## Decisions

1. **Single widened union, no overloads.** `SyncQuerySource<Entry> | Iterable<Entry>` everywhere; `Set`/array/generator all satisfy `Iterable`. `toArray`-first dispatch in `toRows` because `SyncQuerySource` will itself gain `[Symbol.iterator]`.
   - Alternative (overloads per container): rejected — combinatorial, same runtime path.
2. **`has` as structural probe, not interface member.** `typeof (other as {has?: unknown}).has === 'function'` → build `Set<stableKey>` once and probe, else snapshot rows. Native `Set.has` is reference-equality, so wrap it: probe key is `stableKey(entry)`, meaning we still snapshot a `Set<Entry>` of objects once into key space — the win is avoiding O(n) scan per outer row, not avoiding the snapshot.
   - Alternative (require `Has<Entry>` interface): rejected — `Set` doesn't implement it; structural check is zero-touch.
3. **Generation roots as `Iterable` objects with fresh generators**, not `function*` singletons and not eager `Array.from`. Each `[Symbol.iterator]()` constructs from stored A→B bounds.
   - Alternative (keep eager arrays): rejected — `range(1, 1e9)` allocs; laziness is the point of the change.
4. **Root brand via generic param, not subclass.** `MemSyncQuerySource<Entry, TRoot extends Iterable<Entry>>` with `RoMemSource`/`RwMemSource` aliases. CUD later narrows on `TRoot`; no class split now.
5. **`concatAfter.other: Iterable` stays lazy** — no `toRows()` in `concat()`; one-shot `other` consumed once, documented.

## Risks / Trade-offs

- [Risk] One-shot `other` in multi-terminal chains yields `[]` on re-pull → Mitigation: document C# semantics; generation roots are re-iterable so built-ins are safe.
- [Risk] `toRows` spread of infinite generators hangs → Mitigation: same as today for arrays (caller's contract); `take()` before terminal bounds it.
- [Risk] `stableKey` cost dominates set-op fast path → Mitigation: unchanged from today; `has` only removes the scan factor.

## Migration Plan

Purely additive types + lazy generation roots. Rollback: revert `array.ts`/`query.ts` signatures. No data migration.

## Open Questions

None — `string` exclusion and CUD boundary confirmed by owner.
