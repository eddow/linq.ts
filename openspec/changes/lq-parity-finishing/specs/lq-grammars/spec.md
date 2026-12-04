# lq-grammars Specification

## Purpose

Highlighting grammars for `lq` templates are generated from the single
`grammar-def.ts` in `@linq.ts/lq` so the lexer, validators, and editors can
never drift apart.

## MODIFIED Requirements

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
