# lq-grammars Specification

## Purpose

Highlighting grammars for `lq` templates are generated from the single
`grammar-def.ts` in `@linq.ts/lq` so the lexer, validators, and editors can
never drift apart.

## Requirements

### Requirement: Single-source grammar builders

The system SHALL define keywords, clause positions, `${...}` shape, AND the `linq` expression token vocabulary (literals, member access, operators, call surface, object punctuation) once in `grammar-def.ts` and expose pure builders (`getTextMateGrammar`, `getMonarchDef`, Tree-sitter rules source) with a node-only emit script writing the checked-in editor-package artifact (`apps/editors`, relocated from `packages/lq/generated`) stamped with the `lq` version.

#### Scenario: Keyword addition propagates

- **WHEN** a keyword is added to `grammar-def.ts` and the emit script runs
- **THEN** the checked-in editor-package TextMate/Monarch/Tree-sitter sources all contain it and CI fails while they are stale.

#### Scenario: Expression token addition propagates

- **WHEN** an expression token (operator, literal shape, call name) is added to `grammar-def.ts` and the emit script runs
- **THEN** the checked-in TextMate/Monarch sources contain it and CI fails while they are stale.

### Requirement: Grammar fixture parity

The system SHALL keep grammar fixtures lexing identically in the real `parser.ts`
lexer, so clause-position keywords (`u.where` vs `where`) never diverge between
editor highlighting and runtime parsing.

#### Scenario: Member named like a keyword
- **WHEN** a fixture contains `where u.where > 0`
- **THEN** the grammar colors only the clause `where` and `parser.ts` splits the
  same clause boundary.

### Requirement: Injected grammar honours configured tag

The system SHALL emit an injected TextMate grammar that colours `<tag>...` template bodies inside `source.ts`, `source.tsx`, and `source.js` scopes using the configured tag name, in addition to the standalone `source.lq` grammar for `.lq` files.

#### Scenario: Template colours inside TS with default tag
- **WHEN** a TS file contains backtick templates tagged `lq` and no custom tag is set
- **THEN** `from`/`select` carry `keyword.clause.lq` and the placeholder carries `variable.other.placeholder.lq` inside the template scope.

#### Scenario: Template colours inside TS with custom tag
- **WHEN** the tag is configured to `linq` and a TS file contains `linq` backtick templates
- **THEN** those templates are coloured and `lq`-tagged templates in the same file are not.

### Requirement: Emit writes launchable extension files

The system SHALL have the `emit:vscode` script write a complete extension manifest (`languages`, `grammars` including injection, `typescriptServerPlugins`, `configuration` for `lq.tagName`, `main`, `engines`) plus `language-configuration.json`, stamped with the `lq` version.

#### Scenario: Emitted manifest is complete
- **WHEN** `emit:vscode` runs
- **THEN** `generated/vscode-lq/package.json` contains `languages`, both grammar entries, the `lq.tagName` configuration defaulting to `"lq"`, and the plugin contribution, and `check:grammars` fails while any of them are stale.

### Requirement: CUD grammar artifact parity

The shared grammar definition SHALL include operation-first update/insert/delete and their permitted clause positions. Generated TextMate, Monarch, Tree-sitter, injection, and editor artifacts SHALL recognize write templates. Identical words used as properties, strings, or object keys SHALL retain their expression roles instead of splitting clauses.

#### Scenario: Write keyword used as a property
- **WHEN** a template contains `update u in ${users} where u.delete === false select { update: u.update }`
- **THEN** the parser and highlighting distinguish operation/clause boundaries from member and object-key names.

#### Scenario: Regeneration
- **WHEN** grammar artifacts are regenerated
- **THEN** write syntax appears consistently and the existing stale-artifact check detects missing regeneration.
