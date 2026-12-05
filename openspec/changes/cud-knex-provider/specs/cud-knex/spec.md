# Spec Delta: `cud-knex` — SQL-backed CUD tables

## Purpose

SQL CUD over Knex: Example-to-`where` and Predicate-to-`whereRaw` selection, read-modify-write for function Updaters, dialect-aware `returning`, and trx-backed edit sessions. Mirrors the `cud-array` test matrix on sqlite.

## ADDED Requirements

### Requirement: Root-only Knex tables with connection handle

The system SHALL provide `KnexDatabase.from(tableName)` returning a `KnexTableSource` whose `handle` is `{ knex, tableName }`, whose `db` is the owning database, and whose query chains return plain `KnexQuerySource`.

#### Scenario: Root vs chain
- **WHEN** calling `db.from('users')` then `.where(u => u.age > 18)`
- **THEN** the first value exposes `.insert/.update/.delete/.upsert` with `handle = { knex, tableName: 'users' }`; the chained value is a plain query source.

### Requirement: Example compiles to parameterized where, Predicate reuses the compiler

The system SHALL compile Example selections to `where` object form (keys with `undefined` skipped, `null` ⇒ `whereNull`), and Predicate selections via `parsePredicate` + `toKnexWhere` — the exact compiler `where()` uses. `assertSelectionAllowed` guards `{}` identically to Array.

#### Scenario: Example null and undefined
- **WHEN** updating `set={…}` with `sel={ name: undefined, dept: null }`
- **THEN** SQL is `… where "dept" is null …` with no binding for `name`.

#### Scenario: Predicate parity with where()
- **WHEN** deleting with `u => u.age >= 18 && u.dept === 'HR'`
- **THEN** the generated `whereRaw` text/bindings equal `db.from('users').where(samePredicate).toSQL()`.

### Requirement: Insert, update, delete via query builder

The system SHALL implement `doInsert` as `insert(items)` (array or single), `doUpdate` as `where(selection).update(patch)` where object Updaters pass through and function Updaters run read-modify-write (select matched PKs/rows → per-row `fn(row)` → update by identity), and `doDelete` as `where(selection).delete()`. Counts come from the driver; `returning: true` uses `.returning('*')` on pg/sqlite and documents the MySQL fallback.

#### Scenario: Update count and returning on sqlite
- **WHEN** updating 3 HR rows on sqlite with `{ returning: true }`
- **THEN** it resolves the 3 post-update rows; default mode resolves `3`.

#### Scenario: Function updater is read-modify-write in trx scope
- **WHEN** updating with `cur => ({ score: cur.score + 1 })`
- **THEN** the provider selects the matched rows on the same connection/trx, applies one update per row, and never interpolates the closure into SQL.

### Requirement: Upsert as update-or-insert inside one connection

The system SHALL implement `doUpsert` as: select matching rows on the same connection/trx; if any, apply update semantics; else build the insert row (object `data` merged over defined Example fields, or `data(undefined)` result — must be a full row) and insert it. Concurrent races resolve as last-writer-wins (no `ON CONFLICT` in v1; documented).

#### Scenario: Upsert miss seeds from Example
- **WHEN** upserting `sel={id:9}, data={name:'n'}` with no row 9
- **THEN** one row `{id:9, name:'n'}` is inserted and the result is `1`.

### Requirement: forceUnique, allowFullTable, and trx sessions

The system SHALL enforce `forceUnique` from the affected count (select-count before write or driver count after — one extra `count(*)` at most), reject `{}` without `allowFullTable` before touching SQL, and scope every verb to the session trx when inside `createTransaction()` (`commit → trx.commit`, `rollback → trx.rollback`).

#### Scenario: Session rollback undoes writes
- **WHEN** inserting inside `const s = await db.createTransaction()` then `await s.rollback()`
- **THEN** the table is unchanged; with `commit()` the row persists.
