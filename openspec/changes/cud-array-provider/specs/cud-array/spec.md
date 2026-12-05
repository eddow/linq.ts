# Spec Delta: `cud-array` — in-memory CUD tables

## Purpose

In-memory CUD over live `Entry[]` refs: Example/Predicate selection, Updater/Upserter merge, `returning` / `allowFullTable` / `forceUnique`, and staged-copy transactions. First concrete `cud.ts` backend; Knex mirrors its test matrix.

## ADDED Requirements

### Requirement: Root-only Array tables with live backing ref

The system SHALL provide `ArrayDatabase.from(tableName)` returning an `ArrayTableSource` whose `handle` is the live `Entry[]`, whose `db` is the owning database, and whose `where()/select()/join()/…` return plain `ArrayQuerySource` — never another `TableSource`.

#### Scenario: Root returns table, chains return queries
- **WHEN** calling `db.from('users')` then `.where(u => u.age > 18).select(u => u.name)`
- **THEN** the first value is a `TableSource` with `handle` === the store array, and the chained values are plain query sources with no `.insert/.update/.delete/.upsert`.

#### Scenario: Cross-database write is rejected
- **WHEN** calling `dbA.update(dbB.from('users'), { id: 1 }, { name: 'x' })`
- **THEN** it throws `Table belongs to another Database than this.` without touching any array.

### Requirement: Example selection semantics (single source of truth)

The system SHALL match Examples with shared `matchesExample(row, example)` semantics: `undefined` fields are ignored, `null` matches only `NULL`/`null`, all other fields use SameValueZero/deep-value equality consistent with `stableKey`. Predicate selections run the closure inline.

#### Scenario: undefined ignored, null is IS NULL
- **WHEN** updating with `{ name: undefined, dept: null }` over rows `[{dept:'HR'},{dept:null}]`
- **THEN** only the `dept:null` row matches; the `name` key has no effect.

#### Scenario: Empty example requires opt-in
- **WHEN** calling `update({}, …)`, `delete({})`, or `upsert({}, …)` without `allowFullTable: true`
- **THEN** it throws `Empty example matches the whole table…` before scanning (inherited from `ACud` + `assertSelectionAllowed`).

### Requirement: Insert appends clones and reports count or rows

The system SHALL implement `doInsert` by appending structured clones of `items` to the live array and returning the affected count, or the inserted rows when `returning: true`.

#### Scenario: Insert count vs returning
- **WHEN** inserting `[{id:1},{id:2}]` into a 3-row table
- **THEN** default mode resolves `2` and the table has 5 rows; with `{ returning: true }` it resolves the 2 inserted clones (mutating them does not mutate the table).

### Requirement: Update merges Updater over matched rows

The system SHALL resolve each matched row's patch — object spread for `Partial`, `set(row)` result spread for function Updaters (called once per row, in table order) — `Object.assign` it in place, and return the count or the post-update clones when `returning: true`.

#### Scenario: Function updater sees current row
- **WHEN** updating `sel = u => u.id === 1` with `set = cur => ({ score: cur.score + 10 })`
- **THEN** only row 1 changes, `score` increases by 10, and `returning: true` yields its new snapshot.

### Requirement: Delete splices matched rows

The system SHALL remove matched rows in place (preserving survivor order) and return the removed count, or the removed pre-delete clones when `returning: true`.

#### Scenario: Delete with returning
- **WHEN** deleting `u => u.inactive` from `[a(active), b(inactive), c(inactive)]`
- **THEN** it resolves `2` (or `[b, c]` with `returning: true`) and the table is `[a]`.

### Requirement: Upsert updates when matched, inserts merge otherwise

The system SHALL, for `upsert(sel, data)`: if ≥1 row matches, apply `data` as an Updater (object spread, or `data(row)` / `data(undefined)`-per-row result spread) to every matched row; if none matches, build the insert row as `data` (object) or `data(undefined)` (function, must return a full `Entry`) merged over the Example's defined fields, append its clone, and return `1` (or the row with `returning: true`).

#### Scenario: Upsert hits existing
- **WHEN** upserting `sel={id:1}, data={name:'new'}` with row 1 present
- **THEN** row 1 is patched, no row is added, result is `1`.

#### Scenario: Upsert misses and Example seeds the insert
- **WHEN** upserting `sel={id:9, role:'admin'}, data={name:'n'}` with no match
- **THEN** one row `{id:9, role:'admin', name:'n'}` is appended (`data` wins on conflicts).

### Requirement: forceUnique and atomicity

The system SHALL enforce `forceUnique` centrally: after computing affected rows, `0` affected throws `…no rows…`, `>1` throws `…more than one…`, and the write is fully rolled back (Array: no mutation applied). Without the flag, `0` resolves `0`/`[]` and partial application never happens — each verb is atomic.

#### Scenario: forceUnique rejects ambiguous update
- **WHEN** updating `sel={dept:'HR'}` matching 3 rows with `{ forceUnique: true }`
- **THEN** it throws, the array is unchanged, and without the flag the same call resolves `3`.

### Requirement: Staged-copy transactions

The system SHALL implement `ArrayEditSession` over a deep-staged copy of every table touched: reads inside the session see staged state, `commit()` swaps staged arrays into the store (Tablesources bound to the session's `db` stay valid), `rollback()` discards the copy.

#### Scenario: Commit vs rollback visibility
- **WHEN** inserting a row inside a session then committing
- **THEN** the store contains it afterwards; when rolling back instead, the store is byte-identical to before the session.
