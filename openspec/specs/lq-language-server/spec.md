# lq-language-server Specification

## Purpose

The `lq-ls` language server restores types and completion inside `lq` template
strings by inferring source element types and propagating range-variable types.

## Requirements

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

### Requirement: Completion scope decided in this change

The system SHALL ship member completion and hover for single-`from` queries, or
else state diagnostics-only scope with the follow-up named in the plan — one
behavior, decided here, not deferred silently. Diagnostics SHALL reuse the
runtime error strings verbatim.

#### Scenario: Scope decision is explicit
- **WHEN** the change is applied
- **THEN** either completion/hover ship for single-`from` queries or the plan
  names the follow-up change owning them.

### Requirement: TS Server plugin factory with diagnostics

The system SHALL expose a TypeScript Server plugin factory (`create(info)`) that proxies `getSemanticDiagnostics`, runs `validateSource()` on files containing tag templates, and maps each error to the template range, reusing the runtime error strings verbatim.

#### Scenario: Typo surfaces in VSCode Problems panel
- **WHEN** a TS file contains a template tagged with the configured tag and a bad clause
- **THEN** the Problems panel shows the clause diagnostic with the same message the runtime tag throws, and a clean template shows no diagnostic.

### Requirement: Plugin honours configured tag

The system SHALL resolve the tag name in the plugin as `tsconfig` plugin entry first, then VSCode `lq.tagName` forwarded via `onConfigurationChanged`, defaulting to `"lq"`, and scan only templates using that tag.

#### Scenario: Custom tag diagnosed, default tag ignored
- **WHEN** the tag is configured to `linq` and a file mixes `linq` and `lq` templates with the same typo
- **THEN** only the `linq` template reports the diagnostic.
