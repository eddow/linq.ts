# Tasks

## 1. Shared contract and memory execution

- [ ] 1.1 Export Predicate<Entry> and indexed predicate types through public and provider entries, and update all QueryShape/SyncQuerySource signatures. Verify function inference, object field checking, optional/null/default overloads, and concrete source assignability with compile-time fixtures.
- [ ] 1.2 Implement shared partial normalization/matching using existing equality conventions and reusable IR builders. Verify conjunction, undefined omission, null distinction, empty matches, literal field names, structured local equality, and composition-time capture with focused tests. Document the contract in API comments.
- [ ] 1.3 Update DirectQuerySource, MemQuerySource, operations, and grouped sequences for all eleven shared methods plus whereIndexed/skipWhile/takeWhile. Verify each method against function equivalents, prefix/index semantics, deferred execution, projections, and empty sequences.
- [ ] 1.4 Fix shared and synchronous OrDefault forwarding for partial objects while preserving current default/error policies. Verify missing results, duplicate single rejection, explicit fallback arguments, and null/undefined predicate positions.
- [ ] 1.5 Expand docs-site core/filtering and core/aggregations with the full method inventory, examples for object/function forms, any/all, count/longCount, prefix helpers, capture timing, and default overloads. Update snippets.ts, regenerate highlights, and verify examples against the memory fixtures.

## 2. Knex parity

- [ ] 2.1 Update every Knex query predicate entry point and client-row fallback, compiling partials through bound equality conditions. Verify where, first/single/last families, any/all, count/longCount, composed/grouped sources, current windows, and typed concrete roots.
- [ ] 2.2 Handle partial all() null counterexamples and supported/unsupported value comparisons explicitly. Verify nullable SQL fixtures, empty matches, escaped/literal field names, safe bindings, structured-value rejection, zero SQL during composition, and existing callback regressions.
- [ ] 2.3 Add SQL examples and provider comparison guidance to docs-site filtering and knex/sql-lowering or knex/provider as appropriate. Verify documented examples run against the Knex fixtures and explain collation and structured-value limits.

## 3. IndexedDB parity

- [ ] 3.1 Update IndexedDbQuerySource, predicate operations, and supported materialized fallback paths to accept shared predicates. Verify all eleven shared methods against fake-indexeddb fixtures, including null/undefined/empty matches, projections, grouped sequences, and function compatibility.
- [ ] 3.2 Preserve equality key-range extraction and residual filtering for partials. Verify indexed equality plans, multi-field residuals, structured local equality, no I/O during composition, and correct cursor/transaction completion.
- [ ] 3.3 Add IndexedDB examples and execution guidance to docs-site filtering with links to the available provider documentation. Verify examples with IndexedDB fixtures and clearly describe index optimization and local residual evaluation.

## 4. Integration and documentation verification

- [ ] 4.1 Complete an operator-by-provider checklist covering shared, synchronous, grouped, and client-evaluated implementations. Verify every applicable predicate-taking entry accepts partials at compile time and executes them correctly, while existing binary joins and selectors retain their signatures.
- [ ] 4.2 Update docs-site search metadata for partial/object predicates, verify all snippet references and cross-links, run pnpm --filter docs-site highlight and pnpm --filter docs-site check, and inspect filtering/aggregation/provider pages in the local docs build.
- [ ] 4.3 Run pnpm typecheck, relevant core and Knex suites, the IndexedDB package tests, and import/export checks. Verify cross-provider scalar/null fixtures agree and all existing predicate callback tests pass.
- [ ] 4.4 Run openspec validate add-partial-query-predicates --strict and reconcile implementation against all delta scenarios before marking the change complete.
