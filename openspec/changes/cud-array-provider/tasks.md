# Tasks: CUD Array provider

## Implementation

- [ ] Add an Array `WriteTarget<Entry>` root with `owner`, Array handle, and normal `QuerySource` behavior.
- [ ] Add an Array `ACud` executor implementing `doExecute(target, command, result)` for all four command kinds.
- [ ] Implement partial and predicate matching, per-row function patches, and `expected: 'one'` preflight checks.
- [ ] Implement count and row modes with clone and before/after semantics from the spec.
- [ ] Implement `TransactionalCUD.beginTransaction()` and a staged `Transaction` sharing the parent owner, with lifecycle guards.
- [ ] Export the provider entry points.

## Verification

- [ ] Test cross-owner rejection, both result modes, all commands, empty matches, callbacks, atomicity, and commit/rollback.
- [ ] Run core tests and typecheck.
