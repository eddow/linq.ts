# lq-language-server Specification

## Purpose

The `lq-ls` language server restores types and completion inside `lq` template
strings by inferring source element types and propagating range-variable types.

## ADDED Requirements

### Requirement: Type inference and completion for single-from queries

The system SHALL locate `` lq`…` `` templates, infer the element type of
`in ${src}` from the TypeScript program, propagate the range-variable type
through `where`/`orderby`/`select` fragments, and offer member completion, hover,
and diagnostics reusing the runtime error strings verbatim.

#### Scenario: Typo completed and diagnosed
- **WHEN** editing `` lq`from u in ${users} where u.█ select u` `` with
  `users: User[]`
- **THEN** completion offers `User` members and `u.nam` reports the same unknown
  identifier message the runtime tag throws.
