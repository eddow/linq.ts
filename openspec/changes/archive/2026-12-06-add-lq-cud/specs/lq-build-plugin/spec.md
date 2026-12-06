# Spec Delta

## ADDED Requirements

### Requirement: CUD runtime and compile parity

Build validation SHALL recognize the shared CUD grammar and diagnostics. Compile mode SHALL construct the same deferred write-only source with equivalent target/source guards and lifecycle behavior as runtime mode. Unsupported compile shapes SHALL retain runtime fallback without executing writes during compilation or construction. Source expressions SHALL be evaluated once when constructing the operation.

#### Scenario: Compiled increment
- **WHEN** a computed update template is compiled and its result is consumed twice
- **THEN** it applies one update and returns the same results/errors as the runtime tag.

#### Scenario: Invalid source in compiled query
- **WHEN** a compiled read query receives a dynamically supplied write-only source
- **THEN** it rejects through the same runtime guard before consuming that source.

#### Scenario: Bind source expression once
- **WHEN** a target placeholder expression counts its evaluations
- **THEN** compiled and runtime construction each evaluate it once without executing the command.
