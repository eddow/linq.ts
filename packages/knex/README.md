# @linq.ts/knex (private)

SQL provider for `linq.ts`: the same `QuerySource` shape as in-memory, lowered to a
single parameterized statement per terminal (identifiers → `??`, values → `?` — never
interpolated). Includes deferred inspection (`toSQL()` / `toQueryPlan()`), cursor
streaming, and the `executedQueries` statement-budget tests.

```ts
import knex from 'knex'
import { KnexQueryProvider } from '@linq.ts/knex'

const db = knex({ client: 'sqlite3', connection: { filename: ':memory:' } })
const provider = new KnexQueryProvider(db)

const rows = await provider
  .from<User>('users')
  .where((u) => u.age > 25)
  .orderBy((u) => u.age)
  .select((u) => ({ name: u.name, age: u.age }))
  .toArray()

// deferred: inspect without executing (executedQueries stays empty)
const q = provider.from<User>('users').where((u) => u.age > 25).take(10)
q.toSQL() // { sql, bindings }
q.toQueryPlan() // [ { sql, bindings } ] — single statement today

// cursor streaming: never buffers the full set
for await (const row of q) { /* … */ }
```

## What lives where

| File | What it does |
|---|---|
| `src/index.ts` | `KnexQueryProvider` (`from(tableName)` roots, DB-side `range` / `repeat` / `empty` via recursive CTE), `KnexQuerySource` (full `QuerySource` over one `Knex.QueryBuilder`), `KnexClientRowsQuerySource` (post-client-side-set-op rows). |
| `src/engine.ts` | `DbValue` IR → parameterized SQL: `toKnexExpr` (total translation), `toKnexWhere` / `toKnexSelect` / `toKnexOrderChain` / `toKnexJoin` / `toKnexGroupBy` / `toKnexGroupJoin` / `toKnexSetOp`, `postProcessKnexQuery` (boolean-marker + `_values` decoding), `KnexQueryState`. |

Boolean columns travel as `CASE WHEN <cond> THEN <true-marker> ELSE <false-marker> END`
(private-use-area characters) so sqlite `0/1` round-trips to `true/false`; scalar
`select(u => u.col)` projects a single `value` column unwrapped by `toArray()`.

## Key behaviors

* **Deferred** — every operator clones the builder (`cloneWith`, `composed: true`);
  only terminals (`toArray()`, `first()`, `count()`, `any()`, …) execute.
  `probe(N)` uses `LIMIT N` (e.g. `first` → 1 row, `single` → 2 rows).
* **`aggregateBase()`** — paging (`skip`/`take`) wraps the composed query as
  `from(<built> as __agg)` before aggregates so counts respect the window.
* **Set ops** — Knex↔Knex stays one statement (`UNION` / `UNION ALL` / `INTERSECT` / `EXCEPT`);
  branches with `orderBy`/`limit` wrap as `select * from (<branch sql>)` (sqlite rejects
  bare `… union … order by`). Mixed Knex↔rows materialize client-side (`fromRowsClient`).
  `unionBy` keeps first-per-key via `ROW_NUMBER() OVER (PARTITION BY key)`;
  `intersectBy`/`exceptBy` use `WHERE [NOT] IN (<inner keys subquery>)` — plain-column keys only.
* **Joins** — `join(innerTable | KnexQuerySource, outerKey, innerKey, result, mode)` with
  `__outer.*` / `__inner.*` scope-qualified columns, aliased inners (`__jN`) and composed
  inners embedded as `(<subquery SQL>) as __sqN`. `groupJoin` is one statement:
  `LEFT JOIN … GROUP BY outer-key`, outers via `MIN()`, `g` aggregates via
  `COUNT/SUM/AVG/MIN/MAX(CASE WHEN <where-filters> …)`. Plain-column keys only;
  grouped outers entering a join wrap as `from(<grouped sql>) as __sqoN`.
* **Not supported on SQL** (explicit throw, materialize first): `aggregateBy` arbitrary
  folds (use `groupBy` + `sum/count/avg/min/max`), `reverse()` without ordering,
  `order()`/`orderDescending()` without a scalar selection, `join`/`groupJoin` of
  in-memory rows, chained ops after a client-side set op, non-plain-column
  `unionBy`/`intersectBy`/`exceptBy`/`distinctBy` keys. `cast()` runs client-side after
  materialization.

## Diagnostics

* Statement budgets: `tests/diagnostics.test.ts` asserts one statement per composed
  query (`where/order/skip/take/distinct/join/groupBy/aggregates`); check
  `tests/provider.ts:executedQueries` (exhaustive sql + bindings log).
* Error catalog: `… is not supported on Knex: …` / `… materialize with toArray() first`,
  `Bare '__outer' has no column: use '__outer.<column>'`, `Join-scoped column '…'
  compiled outside a join: this is a provider bug`, `Unsupported expression for
  Knex: '…'`, `String operator '…' requires a literal search argument`.
