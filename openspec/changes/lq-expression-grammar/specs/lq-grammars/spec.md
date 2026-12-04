# Spec Delta

## MODIFIED Requirements

### Requirement: Single-source grammar builders

The system SHALL define keywords, clause positions, `${...}` shape, AND the `linq` expression token vocabulary (literals, member access, operators, call surface, object punctuation) once in `grammar-def.ts` and expose pure builders (`getTextMateGrammar`, `getMonarchDef`, Tree-sitter rules source) with a node-only emit script writing the checked-in editor-package artifact (`apps/editors`, relocated from `packages/lq/generated`) stamped with the `lq` version.

#### Scenario: Keyword addition propagates

- **WHEN** a keyword is added to `grammar-def.ts` and the emit script runs
- **THEN** the checked-in editor-package TextMate/Monarch/Tree-sitter sources all contain it and CI fails while they are stale.

#### Scenario: Expression token addition propagates

- **WHEN** an expression token (operator, literal shape, call name) is added to `grammar-def.ts` and the emit script runs
- **THEN** the checked-in TextMate/Monarch sources contain it and CI fails while they are stale.
