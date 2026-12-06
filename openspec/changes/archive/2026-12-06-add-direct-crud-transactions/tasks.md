# Tasks

## 1. Shared scope capability

- [x] 1.1 Add additive declared-target transaction and scoped-query contracts in core CUD exports, preserving existing manual interfaces. Verify existing executor implementations compile and document the capability in API comments.
- [x] 1.2 Define mapped named-root types and conditional transaction exposure. Verify inference for different entry types, callback result types, unsupported executors, and rejected read-only targets with compile-time fixtures.

## 2. Memory scoped execution

- [x] 2.1 Implement the scope capability using existing staging, preserving composed owner identity and shared staging for aliases. Verify array and Set read-own-write behavior and alias consistency in focused memory tests.
- [x] 2.2 Guard transaction query terminals and iterators across derivation and settlement. Verify escaped queries and active iterators reject after commit or rollback while existing manual tests pass. Document lifecycle and existing memory concurrency semantics.

## 3. Knex scoped execution

- [x] 3.1 Implement scoped query roots on the transaction connection with parent ownership and execution guards. Verify read-own-write, escaped queries, iterator lifecycle, and existing manual transaction tests.
- [x] 3.2 Extend direct composition to writable table() roots with entry type preservation. Verify direct write dispatch and existing from() read behavior with runtime and type checks, and document table-root composition.
- [x] 3.3 Verify supported mergeFrom reads earlier transaction writes on the same connection. Coordinate query provenance with manage-cross-source-joins and run relevant SQL merge regressions.

## 4. Named callback orchestration

- [x] 4.1 Add conditional transaction() runtime composition, record validation, safe property handling, original-target write binding, and scoped query binding. Verify foreign roots, invalid targets, empty records, unusual keys, alias targets, and unsupported capability behavior.
- [x] 4.2 Implement callback settlement and result forwarding. Verify synchronous and asynchronous success, two-target rollback, callback error identity, commit failure, rollback AggregateError ordering, binding cleanup, and single settlement using focused integration tests.
- [x] 4.3 Add runnable memory and Knex named-target callback examples to the direct engine docs and update core API documentation. Verify examples use inferred callback roots without a helper object and await all operations.

## 5. Integration checks

- [x] 5.1 Run pnpm typecheck, relevant core and Knex CRUD/merge tests, and pnpm check:imports. Verify direct roots, provider ownership, and engine/provider import separation remain correct.
- [x] 5.2 Validate planning artifacts with openspec validate add-direct-crud-transactions --strict and reconcile implementation against each scenario before marking tasks complete.
