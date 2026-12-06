# Tasks

## 1. Registration, metadata, and engine entry

- [ ] 1.1 Add the core/efl entry and build/package exports with typed entityFrameworkLight registration, session sets, and explicit entities descriptors. Verify inferred entity/method types, invalid registry configuration, and ESM/CJS entry smoke tests.
- [ ] 1.2 Implement standard entity and field decorators, key/dbName/generated metadata, guarded construction, and WeakMap state. Verify direct new rejection, create/materialization permits, composite keys, renamed fields, prototype methods, constructor constraints, and reserved member validation.
- [ ] 1.3 Add the initial docs-site EFL registration/decorator reference and core README engine entry. Verify examples compile with the project's decorator configuration and explain runtime construction enforcement and explicit memory resource bindings.

## 2. Shared query provenance and field mapping

- [ ] 2.1 Add engine-neutral result-shape/materialization contracts and mapping-aware selector IR handling without provider-engine imports. Verify plain/scalar/entity/nested shapes, dbName translation for functions and partial predicates, and no tracking inferred from projected object shape.
- [ ] 2.2 Preserve result descriptors through memory query clones and terminals, grouped results, iterators, and supported set operations. Verify repeated identity, selecting either join side, nested entities, scalar/plain projections, and shape incompatibility rejection.
- [ ] 2.3 Integrate Knex selected-column mapping, safe aliases, nested reconstruction, and nullable join identities. Verify actual SQL retrieves only declared columns, omits password_hash, maps renamed predicates/joins, and retains existing plain query output.
- [ ] 2.4 Integrate IndexedDB mapped reads and local/fallback provenance. Verify selected entities and projections match memory behavior without exposing undeclared fields to the engine.
- [ ] 2.5 Add LQ integration cases selecting u, d, u.name, and nested entities from joins, plus terminal/materializer coverage including first/single/last, minBy/maxBy, grouped values, and iteration. Verify class identity and cache reuse on all supported provider paths with existing LQ syntax.
- [ ] 2.6 Document EFL query shapes, dbName mappings, secret-column retrieval, and ordinary projection behavior in docs-site with runnable join/projection snippets. Verify examples against the provenance integration fixtures.

## 3. Session state and views

- [ ] 3.1 Implement per-session identity maps, loaded/current/baseline accessor state, dirty reversion, immutable loaded keys, and create temporary identities. Verify session isolation, composite cache keys, assignment tracking, snapshot independence, and no-op reverted updates.
- [ ] 3.2 Implement clean-field refresh, preserved local edits, explicit reload, and persisted-data query membership. Verify refresh does not overwrite dirty baselines and unsaved creations do not appear in ordinary query membership. Document shallow tracking and reload behavior with tested examples.
- [ ] 3.3 Implement explicit view read/write mappings and permissions, validating complete identity and writable fields. Verify read-only edit/create/delete rejection, writable base-target patches, renamed keys, omitted secret fields, and separate registration cache namespaces.
- [ ] 3.4 Implement queued entity.delete and users.remove(partial), create/delete cancellation, match capture, and safe empty-match rejection. Verify enqueue performs no I/O, bulk matches use mapped fields, and deleted cached entities cannot later be saved.
- [ ] 3.5 Implement session disposal and escaped-query guards. Verify idempotent idle disposal, rejected operations/mutations after disposal, and pending work discarded without storage writes. Document user-controlled relationship access with getter/setter examples.

## 4. Atomic provider batches

- [ ] 4.1 Add shared atomic batch and named-resource binding capabilities with capability/result preflight. Verify third-party providers can omit the capabilities, unsupported saves reject before mutation, and engine/provider import checks pass. Document the provider-facing contracts.
- [ ] 4.2 Implement memory atomic batches over staged targets and alias handles, supplying generated-value behavior only through explicit strategies. Verify late multi-target rollback, required supplied keys, affected delete identities, and array/Set consistency.
- [ ] 4.3 Implement Knex atomic batches on one transaction connection with reliable generated/deleted results. Verify multi-table rollback, generated key buffering, unsupported returning preflight, mapped patch-only updates, and existing manual transaction regressions.
- [ ] 4.4 Refactor IndexedDB commands to use a supplied native transaction and execute a declared multi-store batch within its active request lifecycle. Verify fake-indexeddb rollback after a later command failure, generated keys, constraint aborts, affected delete identities, completion timing, and rejected cross-database scopes.
- [ ] 4.5 Update IndexedDB provider docs and EFL provider examples for declared atomic saves. Verify examples and clarify single-database scope and capability failures.

## 5. Save lifecycle and request documentation

- [ ] 5.1 Implement stable inserts/updates/instance-delete/bulk-delete planning and saveChanges affected-count result. Verify empty saves, operation ordering, matching earlier inserts/updates with later bulk deletes, and no automatic relationship cascades.
- [ ] 5.2 Publish generated values and baselines only after commit and reconcile removed cached identities. Verify failed saves retain pending state and temporary identities, successful repeated saves create new baselines, and known rollbacks permit correction/retry.
- [ ] 5.3 Guard simultaneous saves, edits/disposal during save, and uncertain commit outcomes. Verify overlap rejection, faulted-session behavior, and cleanup/error propagation without automatic retries.
- [ ] 5.4 Complete docs-site /cud-engines/efl, engine listings, navigation/search, snippets, and package guidance. Include request try/finally lifecycle with save awaited before response delivery, all session/query semantics, views, creation/deletion, and provider limits. Verify snippets compile/run and regenerate highlighted output.

## 6. Integration verification

- [ ] 6.1 Run pnpm typecheck, focused EFL and provider suites, existing query/LQ/CUD regressions, package builds, and import/publish checks. Verify all three providers meet EFL atomicity and query identity scenarios without changing plain-provider result semantics.
- [ ] 6.2 Run docs-site highlight/check/build and inspect the EFL page and linked provider examples for correct rendering and complete API guidance.
- [ ] 6.3 Run openspec validate add-efl-engine --strict and reconcile every scenario and dependency on partial predicates/direct transaction contracts before marking implementation complete.
