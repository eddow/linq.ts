# Proposal: array-laziness

## Why

`ArraySubQuerySource` (`packages/core/src/array.ts`) snapshots on every link: `where` does `realized().filter()` now, `select` does `realized().map()` now. Chaining `where().take(1)` evaluates the predicate over all rows (proven: 4-row log for a 1-row take), `first()` sorts everything then takes `[0]`, and `orderBy.skip.where` double-applies `skip` (probe returned `[C,D]` instead of `[B,C,D]`). C# is pull-based: zero work until enumeration, per-element, early-exit, re-enumerable.

## What Changes

- **Decision point (analyse first, then implement or explicitly reject):** replace snapshot chaining with generator-based deferred pipeline (`Iterable` chain: where/select/order/skip/take/distinct/join/groupBy as `function*` stages), preserving the current observable order `order → skip → take → distinct` unless re-specified.
- Fix `select()` dropping `orders/skip/take` state and `where()` double-applying the window; define single source of truth for pending vs applied pipeline.
- Add short-circuit terminals: `first`/`take`/`any` stop pulling; `count` without predicate uses length fast-path.
- Keep `SubQuerySource` sync (no Promises) and re-enumerable (re-iterating re-pulls from root array, reflecting later mutations like C#).
- Non-goal if analysis says no: infinite sequences, thread-safety, parallel PLINQ.

## Capabilities

### New Capabilities
- `array-deferred-execution`: deferred pull-based pipeline with short-circuit terminals and re-enumerability.
- `array-pipeline-semantics`: single-application ordering/windowing rules fixing skip/where/select interaction.

### Modified Capabilities
- None (behavioral bug-fix + perf; requirement texts are new).

## Impact

- Code: `packages/core/src/array.ts` only (plus tests); `QuerySource` interface unchanged.
- Risk: ordering `distinct` after `take` vs C# order-sensitive chaining must be specified, not silently changed.
- Depends on nothing; informs `interface-parity` short-circuit specs and `knex-laziness` streaming symmetry.
- Gain analysis MUST precede implementation: benchmark eager vs generator on 1k/100k rows for `where.take(1)`, `orderBy.first()`, `select` chains; measure predicate-call counts and allocations. If gains < 2x or code churn endangers parity, keep eager + fix only the double-apply bug.
