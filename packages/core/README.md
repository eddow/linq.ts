# @linq.ts/core

Provider-neutral LINQ surface: composable `QuerySource` / `SyncQuerySource` queries plus
write commands, with an in-memory provider. SQL providers build on this (see `@linq.ts/knex`).

```ts
import { from, range, repeat, empty } from '@linq.ts/core'

const rows = await from(users)
  .where((u) => u.age > 25)
  .orderBy((u) => u.age)
  .select((u) => ({ name: u.name, age: u.age }))
  .toArray()

const total = from(users).sum((u) => u.age)
const first = from(users).first((u) => u.name === 'Alice')
```

## What lives where

| File | What it does |
|---|---|
| `src/query.ts` | `QuerySource` (async terminals) / `SyncQuerySource` (sync, in-memory-only extras) shape, `IterableRoot` guard, `stableKey` value-equality, `Ordering` / `compareBy`, `*OrDefaultImpl` helpers, error helpers. |
| `src/mem-linq.ts` | In-memory roots: `from()` / `range()` / `repeat()` / `empty()`, `DirectQuerySource`, `MemQuerySource`. Deferred: ops append to a pipeline, terminals pull. One-shot generators stream once (C# parity, no memoization). |
| `src/mem.ts` | Writable memory roots: `MemCrudSource` (live `Entry[] \| Set<Entry>`), `MemCrudProvider`, staged `MemTransaction` (commit swaps copies in place). |
| `src/cud.ts` | Write commands: `insert` / `update` / `delete` / `upsert` / `mergeFrom`, `Match` / `Patch`, `CUD` / `Transaction` / `TransactionalCUD`, `ACud` base + `assertWriteAllowed`. |
| `src/direct-crud.ts` | `cud-engine` mixin: `directCrud(provider)` wraps `from()` roots with `DirectWrites` (`insert/update/delete/upsert/mergeFrom` + `*Get`), `DirectProvider` view type. |
| `src/utils.ts` | `mapObject`, `cached1` (identity memo), `overProto` (proxy mixin keeping `this` bound). |
| `src/parse.ts` + `src/nodes.ts` + `src/lx-types.ts` | Lambda → IR: `where(u => …)` / `select` / `join` / `groupBy` compile via `acorn` to `DbValue` (`DbVariable` columns, `DbAtom` literals, `DbOperator` ops). Full operator catalog in `src/operations.ts`. |
| `src/index.ts` | **End-user entry** (`@linq.ts/core`): mem access (`from()` mem overload — writable for object collections, `MemCrudProvider`, read-only roots) + `QuerySource` shapes + CUD command *types*. Ships the plain provider only; compose with `./direct` in userland for root methods. No `parse`/`acorn`. |
| `src/provide.ts` | **Provider entry** (`@linq.ts/core/provide`): everything a library (knex, EF-light) needs — shapes, parsing (`parse`/`acorn`), engines, mem. Import path for providers. |
| `src/direct.ts` | **Cud-engine entry** (`@linq.ts/core/direct`): one engine today — `directCrud` + `DirectWrites` + `DirectProvider` + CUD command types. Future engines (entity-framework-light) add `./<engine>` siblings. Engines import no provider; compose in userland: `directCrud(provider)`. |

## Sync vs async

* `SyncQuerySource` — sync terminals, in-memory only: `whereIndexed`, `selectIndexed`,
  `reverse`, `append`, `prepend`, `skipWhile`, `takeWhile`, `skipLast`, `takeLast`,
  `chunk`, `zip`, `selectMany`. Reach it via `syncSource`, or materialize first.
* `QuerySource` — async terminals (`toArray()`, `first()`, …). `for await` streams
  row-by-row (cursor on remote providers).
* `IterableRoot` — any non-string iterable (`Array`, `Set`, generator, `SyncQuerySource`).
  Strings are rejected (chars vs row ambiguity): `split`/`spread` first.

## Set semantics

`union` / `intersect` / `except` (+ `*By` keyed variants), `concat`, `distinct`,
`sequenceEqual` use value-equality (`stableKey`, sorted-key JSON) — not reference equality.
`unionBy`/`intersectBy`/`exceptBy` keep the first row per key (C# `IntersectBy`/`ExceptBy` parity).

## Writes (CUD)

```ts
// target is a writable root: MemCrudProvider.from(rows), Knex table wrapper, ...
await provider.execute(target, { kind: 'insert', rows: [{ id: 5, name: 'Eve' }] })
await provider.execute(target, { kind: 'update', match: { department: 'HR' }, patch: { age: 26 } })
await provider.execute(target, { kind: 'delete', match: (u) => u.age < 18 })
await provider.execute(target, {
  kind: 'upsert', match: { id: 1 }, insert: { id: 1, name: 'A' }, patch: { name: 'A2' },
})
// mergeFrom: pair source rows with target rows 1:1, else throw before mutating
await provider.execute(target, {
  kind: 'mergeFrom', source: from(incoming),
  match: (t, s) => t.id === s.id,
  whenMatched: (t, s) => ({ age: s.age }),
  whenNotMatched: (s) => ({ ...s }),
})
await provider.executeReturning(target, cmd) // same, returns affected snapshots
```

`update`/`delete` with an empty object `match` (`{}`) select the whole table and throw
unless you pass `allowFullTable: true`. `expected: 'one'` rejects 0 or 2+ matches.
Snapshots are cloned (`structuredClone`) so stored / staged / returned rows never alias.

## Direct named transactions

```ts
import { directCrud } from '@linq.ts/core/direct'

const db = directCrud(MemCrudProvider.instance)
const users = db.from(userRows)
const audit = db.from(auditRows)

// named targets keep entry types; reads observe staged writes, commit persists both
await db.transaction({ users, audit }, async ({ users, audit }) => {
  await users.insert([{ id: 2, name: 'Bo' }])
  await audit.insert([{ id: 1, event: 'hire' }])
  return await users.count() // resolves after commit
})
// a throw rolls everything back, escaped roots reject after settlement
```

Knex: `const dbq = directCrud(new KnexCrudProvider(db)); const users = dbq.table<User>('users')`
— same `transaction({ users, audit }, …)` shape, reads and writes on one connection.
`transaction()` exists only when the provider supports declared-target scoped
transactions (`ScopedTransactionalCUD`: memory, Knex); IndexedDB exposes no transaction method.

## Diagnostics

* Throwing vs `OrDefault`: `first` / `single` / `last` / `elementAt` throw
  `InvalidOperationException`; `firstOrDefault` / `singleOrDefault` / `lastOrDefault` /
  `elementAtOrDefault` return `dft ?? null` (`single*` rethrows on more-than-one).
* Element errors: `Sequence contains no elements (first|single|last)`,
  `Sequence contains more than one element (single)`, `Index N is out of range (elementAt)`.
* `unsupported(op)` — provider stub marker: `… is not supported by this provider: materialize with toArray() first`.
