# Proposal

## Why

LQ projections that keep several fields from one entity repeat the same range variable for every field. Receiver shorthand makes those projections shorter while preserving the meaning and validation of ordinary object projections.

## What Changes

- Allow `select u.{ id, name: u.name.toLowerCase() }` as shorthand for `select { id: u.id, name: u.name.toLowerCase() }`.
- Apply the regular LQ object projection rules to the body. Bare fields copy properties from the receiver. Explicit entries retain their existing expression scope and can compute or rename fields.
- Enforce duplicate output names through shared LQ object validation. The current core parser assigns properties by key, so the plan includes checking and closing any last-write-wins gap on LQ paths.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lq-v1-core` adds receiver shorthand for object projection in `select`.

## Impact

Affects LQ parsing, validation, runtime and build-time lowering, and editor feedback. The initial receiver is a visible range variable. Projection evaluation uses the existing provider paths.
