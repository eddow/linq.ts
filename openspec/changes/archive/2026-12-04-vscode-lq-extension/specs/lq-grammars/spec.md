# Spec Delta

## ADDED Requirements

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
