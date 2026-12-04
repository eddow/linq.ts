# lq-build-plugin Specification

## Purpose

The unplugin build plugin validates `lq` templates at build time and optionally
compiles them to equivalent method calls, reusing the `lq` parser as the single
grammar source.

## MODIFIED Requirements

### Requirement: Compile mode with runtime fallback

The system SHALL offer an opt-in `compile` mode emitting the equivalent
`from(…).where(u => …).select(u => …)` call sequence with sourcemaps; templates
that are not statically analyzable SHALL fall back to the runtime tag unchanged,
never silently diverging. Compile emission SHALL cover continuation queries
(`select … into` chains); shapes outside the supported slice fall back with no
error.

#### Scenario: Compiled output parity
- **WHEN** compiling `` lq`from u in ${users} where u.age > 25 select u.name` ``
- **THEN** the emitted calls return byte-identical rows to the runtime tag on both
  providers, and non-static templates still run via the runtime tag.

#### Scenario: Compiled continuation parity
- **WHEN** compiling `` lq`from u in ${users} where u.age > 25 select u.age into a where a > 30 select a` ``
- **THEN** the emitted calls return byte-identical rows to the runtime tag on both
  providers, and an unsupported shape still runs via the runtime tag.
