# Design: CUD Knex provider

## Context

`KnexQuerySource` and `KnexQueryProvider` already compile read predicates and carry query owner identity. `WriteTarget` inherits `owner` from `QuerySource` and adds only `handle`. `ACud` checks target ownership, validates empty update/delete partial matches, and dispatches a typed command with count or rows result mode. `WriteCommand<Target, Source>` includes `mergeFrom`. The memory provider establishes callback, result, and transaction semantics.

## Goals / Non-Goals

**Goals:** Execute supported writes on the database; preserve query plan ownership across writable roots and derived views; use one execution path for count and row modes; reject unsupported SQL forms before mutation.

**Non-Goals:** Materialize an entire source query in JavaScript to implement `mergeFrom`; promise one SQL syntax across all Knex dialects; require primary-key metadata on every table.

## Decisions

1. Refactor or extend the Knex query provider into one `KnexCrudProvider` that implements `QueryProvider` and `TransactionalCUD`. A `KnexCrudSource<Entry>` extends `KnexQuerySource<Entry>` and adds a table handle. The provider owns the Knex connection; the handle identifies the table. `from(tableName)` remains a query root, while `table(tableName)` yields a writable root. Both and their derived views share the provider's owner identity. Retain the existing `KnexQueryProvider` export as a compatibility alias if existing callers use it.
2. Implement `doExecute` for insert, update, delete, and upsert. Partial matches omit undefined fields, use `whereNull` for null, and parameterize other values. Predicate matches reuse `parsePredicate` and `toKnexWhere`. Object patches become SQL assignments. Function patches receive current-row snapshots and require a transaction plus an unambiguous row locator. Reject when the provider cannot locate or update each matched row safely. An explicit transaction executor uses its transaction connection and shares the parent owner.
3. `expected: 'one'` is checked before mutation in the same transactional scope. A check after a multi-row write cannot satisfy the contract. Upsert uses its explicit `insert` row on a miss and its `patch` on a hit. For a concurrent insert race, rely on a declared uniqueness constraint or report the database conflict; do not claim atomic key-based upsert for arbitrary predicates.
4. `executeReturning` returns post-images for insert/update/upsert and pre-images for delete. Use native `RETURNING` where its dialect and operation support the required image. Reject before mutation if returning cannot be implemented reliably. Keep decoding consistent with existing Knex query results.
5. For `mergeFrom`, accept only a source query whose owner is compatible with the same Knex execution context and whose plan and two-argument match/action expressions compile to SQL. Use a parameterized source subquery and a database-side merge. PostgreSQL 15+ supports `MERGE` for matched updates and unmatched inserts. The initial SQLite path rejects `mergeFrom` before writing because Knex's `updateFrom` helper is PostgreSQL-only and SQLite's `UPDATE FROM` cannot express the insert action. Other dialects also reject until supported and tested.
6. Preserve the shared merge cardinality rule. SQL execution needs a unique match guarantee for both source-to-target and target-to-source directions, established from declared unique keys or a database-side preflight in a suitable transaction. Reject a merge whose uniqueness cannot be established. `executeReturning` for a merge requires dialect support for returning both updated and inserted post-images; reject before writing when unavailable. The SQL source stays in the database, including grouped aggregate sources.

## Risks / Trade-offs

- SQL dialects differ in `MERGE`, `UPDATE FROM`, and `RETURNING` support. Capability checks and dialect-specific tests prevent silent client-side fallback.
- Arbitrary JavaScript closures may capture values the expression compiler cannot translate. Detect this before any write.
- Read/modify/write for function patches can race without a suitable transaction and row identity. Reject unsafe cases rather than updating an ambiguous set.
- PostgreSQL integration tests require a configured PostgreSQL database. SQLite tests cover the basic command path and unsupported-merge rejection.
