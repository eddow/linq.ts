# Spec Delta

## ADDED Requirements

### Requirement: VSIX layout and test contract

The system SHALL define the VSIX layout as `package.json` (languages + grammars + typescriptServerPlugins + configuration for `lq.tagName` + main) with `lq.tmLanguage.json`, `lq.injection.tmLanguage.json`, `language-configuration.json`, and `dist/index.js` (plugin factory), plus an Extension Host launch config and a `vsce package` path.

#### Scenario: Publish fence still holds
- **WHEN** CI checks package visibility
- **THEN** `apps/editors` remains `"private": true` and `@linq.ts/lq` installs with no editor, `typescript`, or VSCode-artifact files.
