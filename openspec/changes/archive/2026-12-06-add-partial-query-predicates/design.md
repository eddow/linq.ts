# Design

## Context

See proposal.md for motivation. QueryShape in core/query.ts declares eleven predicate-taking methods. SyncQuerySource adds whereIndexed, skipWhile, and takeWhile. DirectQuerySource in mem-linq.ts executes staged operations, and MemQuerySource bridges asynchronous reads. Knex has SQL query sources and client-row fallback sources. IndexedDB stores both runnable and parsed predicates for cursor execution and key-range extraction. All three are implemented in this checkout.

Shared OrDefault helpers and synchronous OrDefault implementations currently test typeof predicate === 'function', which would silently drop a partial match. Knex all() separately parses a negated predicate. Memory CUD already ignores undefined, distinguishes null, and uses stableKey equality for other values. SQL CUD has its own column matching logic.

## Goals / Non-Goals

Provide one read predicate contract across public methods and concrete provider classes, preserving existing evaluation order, deferred execution, result cardinality, and supported callback forms. Cover synchronous helper predicates too. Binary join predicates, selectors, entity sessions, and new lookup operators remain outside this change because their input/output contracts differ.

## Decisions

1. Interpret the requested spelling as `((entry: Entry) => boolean) | Partial<Entry>`. Export a shared Predicate<Entry> type from core and the provider-facing entry. Retain optional/null parameters where supported. Introduce the indexed variant using the existing (entry, index) callback signature unioned with Partial<Entry>. Keep CUD Match source-compatible and reuse common matching logic where its semantics align, without adding CUD snapshot behavior to query callbacks.

2. Partial matches enumerate own enumerable string fields and AND the defined values. Undefined fields are omitted, null matches only null, and {} or undefined-only objects match every row. Object fields are literal top-level keys, including names containing dots. Memory and IndexedDB use the existing value-equality convention for nested values, with each field matched as a whole value. SQL supports scalar/null bindings through the current dialect's equality semantics and explicitly rejects structured values it cannot compare reliably. Document collation and structured-value limitations. Existing primitive-entry function predicates remain valid. Partial<T> retains TypeScript's built-in primitive behavior without inventing a second scalar shorthand API.

3. Normalize object predicates into both a local matcher and the existing DbValue representation as appropriate. Do not stringify objects into generated JavaScript closures for SQL parsing. Reuse expression builders and parameter binding, avoiding new ad hoc SQL concatenation. Null handling and all() negation must agree with local matching, including nullable columns. For partial all({ name: 'Ada' }), a null name is a counterexample, even though SQL NOT(column = ?) yields UNKNOWN. Preserve the existing callback path independently.

4. Snapshot the partial object's field/value inputs at query composition or terminal invocation so subsequent mutation cannot change a deferred query inconsistently between providers. Use existing supported value copying utilities for structured in-memory values. Normalize once at public boundaries and keep internal pipeline operations callable/parsed. Sync whereIndexed object matches ignore index, while callback index behavior stays intact. skipWhile/takeWhile retain prefix semantics.

5. Inventory all entry points explicitly. QueryShape methods are where, first, firstOrDefault, single, singleOrDefault, last, lastOrDefault, any, all, count, longCount. Additional sync predicates are whereIndexed, skipWhile, takeWhile. Include MemQuerySource, DirectQuerySource, grouped inner sequences, KnexClientRowsQuerySource, and IndexedDB fallbacks. Derived queries match their current projected entry shape. Preserve unsupported-operation behavior where a provider does not expose a helper.

6. Forward object predicates through shared and synchronous OrDefault implementations without conflating them with the second default-value argument. Document `firstOrDefault({ id: 1 }, fallback)` and `firstOrDefault(null, fallback)`. Preserve existing default/error policies and single's duplicate rejection. Required predicate parameters reject absent or invalid runtime inputs. Optional predicate omission keeps existing behavior.

7. Knex compiles object equality to parameterized conditions, respects query windows, and retains server-side filtering. IndexedDB uses compatible equality IR for key-range extraction, retains residual checks, and opens no database during composition. Object matching must also work after grouping, joins, projections, and existing client-side transitions wherever predicates already work.

8. Expand docs-site filtering into the central reference with the complete operator list and semantics. Add count/longCount and any/all examples, prefix helper examples, default overloads, and SQL/IndexedDB behavior. Update snippets.ts and regenerate snippets.gen.ts using the highlight script. Update search terms so partial/object predicates are discoverable. Keep examples type-checked or exercised alongside matching provider fixtures.

## Risks / Trade-offs

- A broad signature update can hide runtime omissions. Use an explicit operator-by-provider checklist and shared behavioral fixtures, with concrete-source type checks as well as interface checks.
- SQL null logic and all() negation can disagree with local evaluation. Test null, non-null, and empty rows on all providers.
- Structured equality differs by backend. Reuse local equality and explicitly reject unsupported SQL values, documenting the boundary without silently dropping fields.
- Existing OrDefault catches may mask failures. Test forwarding and existing default policies separately, and avoid unrelated exception-policy changes.
- IndexedDB is complete in an active change awaiting archive. This proposal targets its checked-in source and keeps its existing query/lifetime guarantees.

## Migration Plan

Deliver shared types and normalization with all provider implementations and docs in one change. Existing predicate functions remain source-compatible. Run cross-provider cases, type checks, and docs checks before adoption. No schema or stored-data migration is needed.
