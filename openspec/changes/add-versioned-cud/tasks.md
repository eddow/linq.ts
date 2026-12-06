# Tasks

## 1. Contracts and metadata

- [ ] 1.1 Add optional expected-version command metadata, provider metadata/declaration and conditional-write contracts, and serializable conflict/missing error types. Verify source compatibility for existing providers, type inference, protocol serialization, and API comments.
- [ ] 1.2 Implement metadata discovery/declarations for Knex columns and unique keys and memory/IndexedDB declared fields/keys. Verify empty targets, custom fields, composite identities, confirmed unversioned targets, unknown metadata rejection, incompatible column types, and explicit cache invalidation. Document declaration examples with tests.

## 2. Versioned wrapper and direct API

- [ ] 2.1 Add core/versioned source/build/package exports, stable wrapper composition, owner/root rebinding, and metadata activation. Verify repeated composition, double-wrapper prevention, foreign roots, concrete root types, reads, and unversioned command regressions.
- [ ] 2.2 Enforce identity/version inputs, managed insert version 1, patch version protection, safe increments, and unsupported versioned command rejection. Verify function/object patches, aliased fields, broad matches, upsert/mergeFrom, overflow, and insert batches before mutation.
- [ ] 2.3 Forward version options through direct update/delete and returning variants, preserving count/row success contracts. Verify direct dispatch and compile-time option coverage, and document executable direct examples and initialization rules in docs-site.

## 3. Atomic provider adapters

- [ ] 3.1 Implement memory conditional writes and staged-commit validation/replay or resource revision coordination. Verify competing standalone writers, two staged transactions, unrelated intervening changes in the same handle, all-target preflight, array/Set consistency, and conflict snapshots.
- [ ] 3.2 Implement Knex native conditional writes, transactional conflict capture, returning support, and numeric driver normalization. Verify two independent writers, stale/missing rows, nullable projections, custom/composite keys, rollback, bound SQL, and separate treatment of busy/serialization errors.
- [ ] 3.3 Integrate IndexedDB conditional execution with the native atomic command/batch refactor from add-efl-engine. Verify read/compare/write occurs within one transaction, simultaneous version 2 requests cannot both commit, conflict aborts roll back prior writes, and generated versions resolve only after native completion.
- [ ] 3.4 Add provider guidance for declared fields, SQL discovery, supported scopes, mapped current-record projections, and existing-data backfill. Verify examples on provider fixtures and document managed-writer and identity-reuse limitations.

## 4. Transactions and EFL

- [ ] 4.1 Wrap manual/scoped transaction executors and atomic batches to preserve version checks and mark failed explicit transactions non-committable. Verify catch-then-commit cannot persist preceding writes after a conflict and automatic direct callbacks roll back completely.
- [ ] 4.2 Integrate version metadata with EFL loaded fields and save commands, excluding managed versions from patches and applying new versions only after commit. Verify late multi-entity conflicts preserve pending edits and loaded versions, and unloaded remove(partial) rejects only on versioned sets.
- [ ] 4.3 Add typed versioned EFL expectVersion(entity, clientVersion). Verify a freshly loaded version 3 entity still conflicts when the client supplied 2, successful saves clear overrides, failures retain them, and ordinary entity loading never bypasses client expectations.
- [ ] 4.4 Respect EFL/read-source mappings when materializing current conflict rows. Verify omitted password hashes, renamed version fields, read-only views, unavailable current view records, and detached serializable snapshots.
- [ ] 4.5 Document direct transaction and EFL integration with a request-independent frontend resolution example. Verify the client retains its old record and patch, receives current data on conflict, disposes the first session, and resubmits using the latest observed version, including a second intervening conflict.

## 5. Packaging, docs, and integration

- [ ] 5.1 Complete docs-site /cud-engines/versioned, navigation/search, snippets, engine listings, and core README. Regenerate highlights and verify code samples, custom field configuration, error payloads, result types, provider declarations, and unsupported operations.
- [ ] 5.2 Run pnpm typecheck, focused versioned/provider/EFL/direct suites, existing query and CUD regressions, package builds, and import/publish checks. Verify wrapper composition retains applicable capabilities and all three adapters satisfy the conflict protocol.
- [ ] 5.3 Run docs-site highlight/check/build and inspect the new page and provider links. Verify a reader can implement the complete FE round trip without a server-side baseline or persistent session.
- [ ] 5.4 Run openspec validate add-versioned-cud --strict and reconcile every scenario, including transaction/batch dependencies, before marking implementation complete.
