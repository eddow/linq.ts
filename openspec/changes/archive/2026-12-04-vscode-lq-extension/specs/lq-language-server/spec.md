# Spec Delta

## ADDED Requirements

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
