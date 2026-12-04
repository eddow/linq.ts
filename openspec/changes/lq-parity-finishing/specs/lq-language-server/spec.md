# lq-language-server Specification

## Purpose

The editor-surplus language service restores types and completion inside `lq`
template strings by inferring source element types and propagating range-variable
types.

## ADDED Requirements

### Requirement: Completion scope decided in this change

The system SHALL ship member completion and hover for single-`from` queries, or
else state diagnostics-only scope with the follow-up named in the plan — one
behavior, decided here, not deferred silently. Diagnostics SHALL reuse the
runtime error strings verbatim.

#### Scenario: Scope decision is explicit
- **WHEN** the change is applied
- **THEN** either completion/hover ship for single-`from` queries or the plan
  names the follow-up change owning them.

## MODIFIED Requirements

### Requirement: Type inference and completion for single-from queries

The system SHALL locate `` lq`…` `` templates, infer the element type of
`in ${src}` from the TypeScript program, and propagate the range-variable type
through `where`/`orderby`/`select` fragments.

#### Scenario: Typo completed and diagnosed
- **WHEN** editing `` lq`from u in ${users} where u.█ select u` `` with
  `users: User[]`
- **THEN** completion offers `User` members and `u.nam` reports the same unknown
  identifier message the runtime tag throws.

#### Scenario: Typo diagnosed with inferred types
- **WHEN** editing `` lq`from u in ${users} where u.█ select u` `` with
  `users: User[]`
- **THEN** `u.nam` reports the same unknown identifier message the runtime tag throws.

