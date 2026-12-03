# Proposal: query-language-parity

## Why

Even with a complete expression compiler, the language surface is too small for real local+remote use: no pagination (`skip`/`take`), no `distinct`, no multi-key ordering, no joins, and `groupBy` result parsing ignores the `items` subquery (so only `key` passthrough works). The deferred `+subquery cp` work never landed, blocking any correlated or set-based query.

## What Changes

- Extend `QuerySource`/`SubQuerySource`/`BaseQuerySource` with `skip(n)`, `take(n)`, `distinct()`, `thenBy`/`thenByDescending` (or `orderBy` overload carrying prior keys), and document ordering-stability semantics.
- Add `join` (inner + left) with key selectors and result selector across both Array and Knex providers.
- Finish `parseGroupResult`: capture `key` references and `items.<agg|where|select>` subquery chains so grouped aggregations and filtered aggregates translate.
- Implement Knex `limit/offset/distinct/orderBy-chain/join/groupBy-expression-keys` counterparts; Array versions execute in-memory with identical semantics.
- Add cross-provider parity test harness (same dataset, same assertions, Array vs sqlite).

## Capabilities

### New Capabilities
- `query-paging-ordering`: `skip`/`take`/`distinct`/multi-key ordering with stable, documented semantics on both providers.
- `query-joins`: Inner/left `join` with key + result selectors on both providers.
- `groupby-subqueries`: Grouped result selectors over `key` + `items` aggregations/subqueries on both providers.

### Modified Capabilities
- None (no existing specs; deltas captured as new capabilities).

## Impact

- **BREAKING** (additive, minor): `QuerySource` interface grows; custom providers must implement new abstract members (provide default throws with migration note).
- Code: `packages/core/src/query.ts`, `array.ts`, `parse.ts`, `nodes.ts`; `packages/prov-knex/src/engine.ts`, `index.ts`; tests in both packages.
- Depends on `revive-stabilize` (green tree) and `knex-expression-compiler` (expression core reused for join keys and group keys).
