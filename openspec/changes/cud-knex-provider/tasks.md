# Tasks: CUD Knex provider

## 1. Unified provider and writable roots

- [ ] 1.1 Add a Knex CRUD provider implementing `QueryProvider` and `TransactionalCUD`; verify query roots, writable roots, and derived views share owner identity while only writable roots have a table handle.
- [ ] 1.2 Preserve existing Knex query-provider callers through a compatible export and verify Knex query tests still pass.

## 2. Basic CUD commands

- [ ] 2.1 Implement `doExecute` for insert, update, delete, and upsert with partial and predicate matching; verify sqlite tests for all four commands and query-predicate parity.
- [ ] 2.2 Implement object and function patches, refusing ambiguous per-row writes; verify current-row function updates and rejection without mutation when rows cannot be identified.
- [ ] 2.3 Enforce `expected: 'one'` before mutation and use the explicit upsert insert row on a miss; verify zero/multiple match rejection and upsert hit/miss tests.
- [ ] 2.4 Implement count and row modes with correct post-images and delete pre-images; verify sqlite returning behavior and pre-write rejection for unsupported dialect/result combinations.

## 3. Transactions

- [ ] 3.1 Implement a Knex transaction executor sharing the provider owner and using its transaction connection; verify commit, rollback, cross-owner rejection, and rejection after completion.

## 4. SQL-native merge

- [ ] 4.1 Compile a compatible Knex source query plus two-argument match and action expressions into parameterized PostgreSQL merge SQL; verify a grouped aggregate update and mixed insert/update on PostgreSQL 15+.
- [ ] 4.2 Enforce unique match cardinality and reject unsupported owners, expressions, dialects, and returning modes before mutation; verify duplicate-match and sqlite unsupported-merge tests.
- [ ] 4.3 Document supported PostgreSQL versions and merge result behavior; verify count and available row-returning modes with database integration tests.

## 5. Integration

- [ ] 5.1 Run Knex tests, core and Knex typechecks, and strict OpenSpec validation; resolve regressions against the shared CUD contract.
