# lq-language-server Specification

## Purpose

The `lq-ls` language server restores types and completion inside `lq` template
strings by inferring source element types and propagating range-variable types.

## Requirements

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

### Requirement: CUD scope and field feedback

Editor tooling SHALL recognize CUD range variables and insert-source variables, infer available entry members from target/source expressions, and validate selected patch/insert fields where type information is available. Syntax diagnostics SHALL match shared runtime clause-index messages. Tooling SHALL retain one common tag return signature and SHALL NOT claim conditional TypeScript return inference from template text.

#### Scenario: Computed patch completion
- **WHEN** editing `update u in ${users} select { age: u. }` with typed users
- **THEN** completion offers user members and invalid selected fields are diagnosed when their target type is known.

#### Scenario: Invalid write structure
- **WHEN** a delete includes a select clause or an update lacks its terminal object selection
- **THEN** editor and runtime validation report the same structural diagnostic at the offending clause.

#### Scenario: Dynamic operation source
- **WHEN** a source expression's read/write kind cannot be statically established
- **THEN** tooling preserves the common API and runtime source validation remains authoritative.
