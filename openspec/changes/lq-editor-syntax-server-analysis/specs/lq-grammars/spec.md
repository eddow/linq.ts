# Spec Delta

## MODIFIED Requirements

### Requirement: Single-source grammar builders
The system SHALL define keywords, clause positions, `${...}` shape, AND the `linq` expression token vocabulary (literals, member access, operators, call surface, object punctuation) once in `grammar-def.ts` and expose pure builders (`getTextMateGrammar`, `getMonarchDef`, Tree-sitter rules source) with a node-only emit script writing the checked-in editor-package artifact (`apps/editors`, relocated from `packages/lq/generated`) stamped with the `lq` version. The system SHALL NOT hardcode any color values: theming stays entirely with the user's theme; the fix is scope/token wiring so the rendered glyph always agrees with what the token inspector reports for that span.

#### Scenario: Rendered color agrees with inspector
- **WHEN** a template contains `where u.age > 18` and the inspector reports the `lq` operator scope/token for `>`
- **THEN** the rendered `>` uses whatever color the active theme assigns to that reported scope/token — never the error color — with and without semantic highlighting enabled, in any theme.

#### Scenario: Keyword addition propagates
- **WHEN** a keyword is added to `grammar-def.ts` and the emit script runs
- **THEN** the checked-in editor-package TextMate/Monarch/Tree-sitter sources all contain it and CI fails while they are stale.

#### Scenario: Expression token addition propagates
- **WHEN** an expression token (operator, literal shape, call name) is added to `grammar-def.ts` and the emit script runs
- **THEN** the checked-in TextMate/Monarch sources contain it and CI fails while they are stale.

## ADDED Requirements

### Requirement: Semantic-token parity for operators and JSX coverage
The system SHALL emit semantic tokens for every operator matched by the static `keyword.operator.lq` rule, keep the builder indices aligned with the legend, and cover `javascriptreact` (plus `typescriptreact`) in the extension-host document selector and the JSX scopes in the injection grammar, so `>` in any TS/JS/JSX template gets the `lq` semantic token and never keeps the raw-TS error styling that contradicts the inspector.

#### Scenario: Operator semantic token emitted
- **WHEN** a document contains `` lq`from u in ${users} where u.age > 18 select u` ``
- **THEN** the semantic-tokens provider emits the `lq` operator token spanning `>`, and the last token in the response is never silently dropped.

#### Scenario: JSX template covered
- **WHEN** a `.jsx` file contains an `lq` backtick template with `u.age > 18`
- **THEN** `>` carries the `lq` operator scope/token (not the TS error styling) and template errors surface as diagnostics.

