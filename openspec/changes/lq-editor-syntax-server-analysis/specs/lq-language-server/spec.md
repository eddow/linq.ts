# Spec Delta

## MODIFIED Requirements

### Requirement: TS Server plugin factory with diagnostics
The system SHALL expose a TypeScript Server plugin factory (`create(info)`) that proxies `getSemanticDiagnostics`, runs `validateSource()` on files containing tag templates, and maps each error to the template range, reusing the runtime error strings verbatim. The packed extension SHALL ship the compiled plugin entry (the `src/index.ts` bundle output) inside `generated/vscode-lq/` and declare it loadable in the manifest's `typescriptServerPlugins` contribution with `enableForWorkspaceTypeScriptVersions` set, so installing the VSIX (or pressing F5 from `generated/vscode-lq`) activates diagnostics with zero extra setup; `check:grammars` SHALL fail while the plugin bundle or declaration is missing or stale.

#### Scenario: Typo surfaces in VSCode Problems panel
- **WHEN** a TS file contains a template tagged with the configured tag and a bad clause
- **THEN** the Problems panel shows the clause diagnostic with the same message the runtime tag throws, and a clean template shows no diagnostic.

#### Scenario: Fresh install shows diagnostics
- **WHEN** the user installs the packed VSIX into a stock VSCode with a workspace TypeScript version and opens a file with a bad `lq` template
- **THEN** a diagnostic appears without manually enabling any plugin or reloading with special flags, because the plugin bundle and its manifest declaration shipped together.

### Requirement: Completion scope decided in this change
The system SHALL ship member completion and hover for single-`from` queries, or else state diagnostics-only scope with the follow-up named in the plan — one behavior, decided here, not deferred silently. Diagnostics SHALL reuse the runtime error strings verbatim. Hover SHALL show the member's TypeScript type alongside the range-variable binding (`u: User`, `u.age: number`); completion SHALL offer the element-type members derived from the same `makeTemplateResolver` path as diagnostics.

#### Scenario: Scope decision is explicit
- **WHEN** the change is applied
- **THEN** either completion/hover ship for single-`from` queries or the plan names the follow-up change owning them.

#### Scenario: Hover shows member type
- **WHEN** hovering `u.age` in `` lq`from u in ${users} where u.age > 18 select u` `` with `users: User[]`
- **THEN** the hover shows `number` (the TypeScript type of `age` on the inferred element type).

#### Scenario: Completion offers members
- **WHEN** editing `` lq`from u in ${users} where u.█ select u` `` with `users: User[]`
- **THEN** completion offers `User` members.

## ADDED Requirements

### Requirement: Generic result-type checked against select projection
The system SHALL thread the `lq<...>` generic type argument through template scanning (the `<{...}>` text today captured-but-discarded by generics skipping) and, when a TS program is available, compare the declared result shape against the terminal `select` projection: a template whose projected keys/types contradict the declared generic SHALL report a result-shape mismatch diagnostic naming the declared and projected shapes. Templates without a generic, and environments without a program (syntax-only validation), SHALL stay silent — never a false positive from a missing type.

#### Scenario: Declared shape contradicts projection
- **WHEN** editing `` lq<{ x: number }>`select { y: 42 }` ``
- **THEN** the editor reports a result-shape mismatch diagnostic naming the declared `{ x: number }` shape and the projected `{ y: ... }` shape.

#### Scenario: Matching shape stays clean
- **WHEN** editing `` lq<{ y: number }>`select { y: 42 }` `` or `` lq`select { y: 42 }` `` (no generic)
- **THEN** no result-shape diagnostic is reported for the generic check.
