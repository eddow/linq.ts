# Spec Delta

## MODIFIED Requirements

### Requirement: Single extension ships colouring and diagnostics
The system SHALL ship one VSCode extension (Marketplace id `linq-ts.lq`) from `apps/editors` that contributes TextMate colouring and TS Server diagnostics together, with no separate LSP process required for VSCode. The packed VSIX SHALL contain the TextMate grammars, the extension-host bundle (`dist/extension.js`), the TS Server plugin bundle, and a manifest declaring all of them; installing the VSIX SHALL activate colouring, semantic tokens, diagnostics, and (per the decided scope) hover/completion with zero manual plugin steps.

#### Scenario: Install one VSIX and get both
- **WHEN** the user installs the `linq-ts.lq` VSIX in VSCode
- **THEN** `.lq` files are coloured, tag templates inside TS files are coloured, and template errors appear as diagnostics.

#### Scenario: Packed VSIX is self-contained
- **WHEN** the user installs the VSIX and runs `Developer: Inspect Editor Tokens and Scopes` on `>` in `` lq`from u in ${users} where u.age > 18 select u` ``
- **THEN** the inspector shows the `keyword.operator.lq` TextMate scope and the `lq` operator semantic token, the glyph renders with that token's theme color, and no error styling appears.
