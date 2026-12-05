# Spec Delta: `mem-iterable-roots` — read-only iterable roots with membership fast path

## Purpose

In-memory queries over any read-only iterable (Array, Set, generator) with an optional O(1) membership probe that set combinators exploit.

## ADDED Requirements

### Requirement: Iterable roots at from

The system SHALL accept any non-string `Iterable<Entry>` as an in-memory query root, and SHALL expose the source for re-iteration when the root supports it.

#### Scenario: Set root queries

- **WHEN** running `from(new Set(users)).where(u => u.age > 25).toArray()`
- **THEN** the result equals the array-root result.

#### Scenario: Generator root queries

- **WHEN** running `from((function*(){ yield a; yield b; })()).where(...).toArray()`
- **THEN** rows stream through the pipeline without pre-materialization.

#### Scenario: String root rejected

- **WHEN** calling `from("abc" as any)`
- **THEN** it throws an ambiguity error directing to `split`/`spread` first.

#### Scenario: One-shot generator keeps C# semantics

- **WHEN** pulling two terminals from a one-shot generator root
- **THEN** the second pull yields `[]` (no silent memoization).

### Requirement: Re-iterable generation roots

The system SHALL implement `range/repeat/empty` as lazy re-iterable roots yielding a fresh iterator per pull with no upfront allocation.

#### Scenario: Range re-enumerates

- **WHEN** running `range(1,3).toArray()` twice and `range(1,10).skip(2).take(3).toArray()`
- **THEN** both pulls return full rows and the window returns `[3,4,5]`.

### Requirement: Optional membership probe on read-only roots

The system SHALL let a read-only root expose `has(entry): boolean`, and set combinators SHALL consult it before snapshotting the inner side.

#### Scenario: Set inner side avoids O(n) scan per outer row

- **WHEN** running `outer.intersect(new Set(inner))` where the Set exposes `has`
- **THEN** membership uses the probe and the result matches value-equality semantics.

#### Scenario: Plain generator inner side still works

- **WHEN** running `outer.intersect(generatorOf(inner))` with no `has`
- **THEN** the operator snapshots rows as today and results are identical.
