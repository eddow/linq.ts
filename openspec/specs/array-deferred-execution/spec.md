# array-deferred-execution Specification

## Purpose

Pull-based in-memory execution so chained queries do no work until enumerated and stop early.

## Requirements

### Requirement: Deferred pipeline with short-circuit terminals
The system SHALL defer `where/select/orderBy/skip/take/distinct/join/groupBy` until a terminal (`toArray/first/count/sum/...`) pulls, invoking predicates/selectors lazily and stopping once the terminal is satisfied.

#### Scenario: Take short-circuits predicate
- **WHEN** running `from(users).where(loggedPred).take(1).toArray()`
- **THEN** the predicate is invoked once (not per row) and the result equals the eager result.

#### Scenario: First over ordered source avoids full sort when possible
- **WHEN** running `orderBy(age).first()` over N rows
- **THEN** the result is the minimum row and selector invocations are documented as full-scan (sort needs all keys) unless a min-tracking fast path is specified.

#### Scenario: Re-enumeration re-pulls
- **WHEN** materializing the same chained query twice with a root-array mutation in between
- **THEN** the second `toArray()` reflects the mutation.

### Requirement: Single-application pipeline ordering
The system SHALL apply each pending operator exactly once regardless of `where`/`select` interleaving, with documented order `order → skip → take → distinct` preserved unless the spec redefines it.

#### Scenario: Skip-then-where applies skip once
- **WHEN** running `orderBy(age).skip(1).where(age > 0).toArray()` over ages `[10,20,30,40]`
- **THEN** the result is `[20,30,40]` (skip applied once), matching Knex `OFFSET` semantics.

#### Scenario: Skip-then-select preserves window
- **WHEN** running `orderBy(age).skip(1).select(name)` over the same rows
- **THEN** the result has 3 rows, identical to filtering the skipped window.
