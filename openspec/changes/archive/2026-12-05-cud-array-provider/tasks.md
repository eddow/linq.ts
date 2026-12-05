# Tasks: CUD memory provider

## Implementation

- [x] Add an memory `WriteTarget<Entry>` root with `owner`, array or set handle, and normal `QuerySource` behavior.
- [x] Type `ACud` by handle and support live `Entry[] | Set<Entry>` roots.
- [x] Add an memory `ACud` executor implementing `doExecute(target, command, result)` for all four command kinds.
- [x] Implement partial and predicate matching, per-row function patches, and `expected: 'one'` preflight checks.
- [x] Implement count and row modes with clone and before/after semantics from the spec.
- [x] Implement `TransactionalCUD.beginTransaction()` and a staged `Transaction` sharing the parent owner, with lifecycle guards.
- [x] Expose `transaction.query(target)` over staged rows and isolate callback arguments from stored rows.
- [x] Export the provider entry points.

## Verification

- [x] Test cross-owner rejection, both result modes, all commands, empty matches, callbacks, atomicity, and commit/rollback.
- [x] Run core tests and typecheck.

- [x] Consolidate query sources in `mem-linq.ts` and provider, writable source, and transaction in `mem.ts`; remove proxy delegation.
