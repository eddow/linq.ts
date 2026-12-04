# Spec Delta

## MODIFIED Requirements

### Requirement: Type inference and completion for single-from queries

The system SHALL locate `` lq`…` `` templates, infer the element type of `in ${src}` from the TypeScript program, propagate the range-variable type through `where`/`orderby`/`select` fragments, and emit semantic tokens for expression positions (literals, variables, properties, operators, calls) derived from the same `grammar-def.ts` expression vocabulary as the static TextMate grammar.

#### Scenario: Typo completed and diagnosed

- **WHEN** editing `` lq`from u in ${users} where u.█ select u` `` with `users: User[]`
- **THEN** completion offers `User` members and `u.nam` reports the same unknown identifier message the runtime tag throws.

#### Scenario: Typo diagnosed with inferred types

- **WHEN** editing `` lq`from u in ${users} where u.█ select u` `` with `users: User[]`
- **THEN** `u.nam` reports the same unknown identifier message the runtime tag throws.

#### Scenario: Expression tokens emitted

- **WHEN** a document contains `` lq`from g in ${rows} where g.key != 'Finance' select { dept: g.key, n: g.count() }` ``
- **THEN** the semantic-tokens provider emits variable/property/operator/string/call tokens for the expression spans (not just clause keywords and `${...}` placeholders).

## ADDED Requirements

### Requirement: Placeholder-aware member checking for single-from queries

The system SHALL resolve each `${src}` in `in` position through the TypeScript program to its element type, bind the range variable to that element type inside `where`/`orderby`/`select` fragments, and report unknown member access reusing the runtime error strings verbatim. Placeholders in value position are opaque spans — never checked, never interpolated. Scope is single-`from` only; group aliases and multi-source/join scoping are out of scope.

#### Scenario: Unknown member diagnosed with inferred type

- **WHEN** editing `` lq`from u in ${users} where u.nam != 'x' select u` `` with `users: User[]`
- **THEN** the editor reports the same unknown-identifier message the runtime tag throws for `u.nam`.

### Requirement: Comparison operand-type checking for single-from queries

The system SHALL compare the TypeScript type of the member side against the literal side of comparison operators and report a mismatch diagnostic naming both types; value-position placeholders are always skipped.

#### Scenario: Mismatched comparison diagnosed

- **WHEN** editing `` lq`from u in ${users} where u.age != 'Finance' select u` `` with `age: number`
- **THEN** the editor reports a type-mismatch diagnostic naming `number` vs `string`, while `where u.age != ${threshold}` reports nothing (placeholder is opaque).
