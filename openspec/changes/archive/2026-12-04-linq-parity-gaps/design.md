# Design: linq-parity-gaps

## Context

See proposal.md Why. Current state: `QuerySource`/`SubQuerySource` in `packages/core/src/query.ts`, Array pipeline (`array.ts`) with lazy `ArrayOp` generator stages, Knex single-statement builder (`packages/knex/src/index.ts` + `engine.ts`). `defaultIfEmpty(dft): Promise<Input>` is scalar; `avg` has no `average` alias; no `toDictionary/toLookup/toHashSet/toList/countBy/cast/ofType/order()`.

## Goals / Non-Goals

- Goals: chainable `defaultIfEmpty`, new materializers, `average`+`countBy`, `order()` helpers, optional comparer hook, empty `min/max/average` throw parity.
- Non-Goals: full `IEqualityComparer` object model; EF-style multi-statement lowering for Knex `comparer`/`ofType` guards; `Nullable<T>` numeric overloads; `Index`/`Range` element access.

## Decisions

1. **`defaultIfEmpty` as lazy stage, not terminal.** Array: new `ArrayOp { kind: 'defaultIfEmpty', dft: Input | undefined, hasDefault: boolean }` — `execute()` drains upstream; if empty yields `[dft]` or nothing. Stays composable with `select/where/skip`. Knex: keep builder unchanged, override `cloneWith` flag `defaultIfEmptyDft`; `toArray()/iterateRows()/probe()` do a `LIMIT 1` probe then either run the query or return `[dft]`. Alternative (SQL `UNION ALL SELECT ... WHERE NOT EXISTS`) rejected: dialect-specific, breaks column parity.
2. **Materializers on `BaseQuerySource` where possible.** `toList=toArray`, `toHashSet` via `stableKey` dedup, `toDictionary/toLookup` via single `toArray()` + client grouping (Knex included — grouping client-side avoids `GROUP BY` shape issues). `cast/ofType` are `select`+`where` wrappers so they compose rather than terminate (except naming matches .NET conversion intent).
3. **`average` delegates to `avg`.** Both Array and Knex implement `average` as a one-line forward to keep one SQL path (`AVG`). No new engine code.
4. **`countBy` lowers to existing groupBy.** Array: reuse `groupBy` generator then map to `{key,count}`. Knex: `toKnexGroupBy(keyExpr, {count})` — same path as `groupBy(key,(k,g)=>({n:g.count()}))`. No ad-hoc SQL.
5. **Comparer is Array-only predicate, Knex rejects.** `comparer?: (a,b)=>boolean` replaces `stableKey` equality in Array's `distinctBy/*By/groupBy` hash loops (O(n²) worst case, documented). Knex throws `comparer is not supported on Knex` — single-statement SQL cannot express arbitrary JS equality.
6. **Empty `min/max/average` throw.** Array: `best===null → throwEmpty(op)` instead of `?? 0`. Knex: `aggregateOne` returns `null` from `AVG/MIN/MAX` over zero rows → throw. **BREAKING** from current `0`; migration: `firstOrDefault`-style callers switch to `minBy ?? 0` or catch. `sum/count` stay `0`.
7. **`order()` = `orderBy(x=>x)`.** Identity selector parses as `DbVariable` column/self; Array compares elements directly; Knex orders by the scalar select. Objects: documented as provider-defined (stableKey order on Array, row order on Knex) — mirrors .NET requiring `IComparable`.

## Risks / Trade-offs

- [Risk] `defaultIfEmpty` BREAKING callers expecting `Promise<Input>` → Mitigation: codemod note in tasks + keep `firstOrDefault` for scalar fallback.
- [Risk] O(n²) comparer loops on large arrays → Mitigation: document; default path stays hashed.
- [Risk] Knex `defaultIfEmpty` needs 2 statements (probe + fetch) → Mitigation: probe is `LIMIT 1`; accepted as only sound portable form.

## Migration Plan

1. Land interfaces + Array + Knex behind no flag (minor version bump, BREAKING noted).
2. Update `array.test.ts` `defaultIfEmpty` test + `query-materialization/spec.md` on archive.
3. Rollback: revert change dir; no data migration involved.

## Open Questions

None — Knex-unsupported paths all throw with `toArray() first` guidance per existing convention.
