# lq-grammars Specification

## Purpose

Highlighting grammars for `lq` templates are generated from the single
`grammar-def.ts` in `@linq.ts/lq` so the lexer, validators, and editors can
never drift apart.

## Requirements

### Requirement: Single-source grammar builders

The system SHALL define keywords, clause positions, and `${...}` shape once in
`grammar-def.ts` and expose pure builders (`getTextMateGrammar`, `getMonarchDef`,
Tree-sitter rules source) with a node-only emit script writing the checked-in
editor-package artifact (`apps/editors`, relocated from `packages/lq/generated`)
stamped with the `lq` version.

#### Scenario: Keyword addition propagates
- **WHEN** a keyword is added to `grammar-def.ts` and the emit script runs
- **THEN** the checked-in editor-package TextMate/Monarch/Tree-sitter sources all
  contain it and CI fails while they are stale.

### Requirement: Grammar fixture parity

The system SHALL keep grammar fixtures lexing identically in the real `parser.ts`
lexer, so clause-position keywords (`u.where` vs `where`) never diverge between
editor highlighting and runtime parsing.

#### Scenario: Member named like a keyword
- **WHEN** a fixture contains `where u.where > 0`
- **THEN** the grammar colors only the clause `where` and `parser.ts` splits the
  same clause boundary.
