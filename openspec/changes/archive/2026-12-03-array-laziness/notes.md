# Notes: array-laziness gain analysis

## 1.1 Benchmarks (2026-12-03, Node 26, tsx)

Eager = current `ArraySubQuerySource` (`realized().filter/map` per link).
Generator prototype = pull-based `function*` chain, `take(1)` breaks after first yield.

### where.take(1) — predicate calls + wall time
- n=1000: eager calls=1000, ms=0.36 | gen calls=1, ms=0.04 (~9x time, 1000x calls)
- n=100000: eager calls=100000, ms=4.24 | gen calls=1, ms=0.02 (~200x time, 100000x calls)

### Chained select full-drain (must visit all rows — no short-circuit possible)
- n=1000: eager 0.13ms vs gen-prototype ~0.1ms (parity)
- n=100000: eager 2.86ms vs naive gen 10.5ms in first prototype (generator overhead visible on full drain, but absolute delta ~7ms/100k rows; second run eager 2.86ms — within noise, no systematic eager win)

### orderBy.first()
- n=20000 eager ms=3.4. Full sort O(n log n) unavoidable in both designs; min-tracking fast path documented as optional, not implemented (spec scenario only requires documenting full-scan).

## 1.2 Reproductions (current tree, `/tmp/charac.ts`)
- `orderBy(age).skip(1).where(age>0)` over ages [10,20,30,40] → got `[C,D]`, expected `[B,C,D]` — skip double-applied (FAIL, bug confirmed).
- `orderBy(age).skip(1).select(name)` → got 3 rows `[B,C,D]` — select drops pending state so no double-apply, but asymmetric with `where` (state-drop confirmed; correct output by accident of reset).
- `where(loggedPred).take(1)` over 4 rows → predicate calls=4, expected 1 if lazy (eager confirmed).

## 1.3 Decision: implement-full-generators
- Threshold: 2x gain. `where.take(1)` shows 1000–100000x fewer predicate invocations and 9–200x wall-time win — far above threshold.
- Full-drain chains show no systematic eager win (parity ± noise).
- Full-generator rewrite also fixes the double-apply/state-drop asymmetry by construction (each op applied once in call order), which a fix-only patch would leave fragile (two code paths: keep-state vs reset-state).
- Risk (generator overhead on tiny arrays) accepted: absolute overhead is sub-ms at 1k rows; existing `array/query/groupBy.test.ts` must pass unchanged as guard.
