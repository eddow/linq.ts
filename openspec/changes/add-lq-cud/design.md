# Design

## Context

See proposal.md and delta specs. LQ currently parses read clauses into a shared structural analysis and either executes or emits QuerySource method chains. grammar-def.ts feeds runtime/editor keywords. The tag always returns QuerySource<Output>, and no existing provider query implements then. QueryShape is internal, while QuerySource is the public async shape.

Direct writes currently capture an executor in their bound root methods. Scoped transactions share parent owner identity, so owner alone does not identify the executor to use. Providers and helper functions often consume another source through structural tests, toArray, or iteration, including paths that short-circuit on empty inputs. These are all potential accidental execution paths once a write-only class also implements QuerySource.

## Goals / Non-Goals

Provide operation-first LQ CUD with a shared public query method surface and runtime operation-kind validation. Regular read execution remains repeatable and non-thenable. Initially support single-target update/delete, constant-object insert, and materialized query-source insert. Join-based writes, upsert/merge DSL, returning projections, and changing ordinary read caching are outside this change.

## Decisions

### Public source type and awaitability

Implement WriteOnlyQuerySource<Entry> in core against public QuerySource<Entry>, with explicit throwing members for unsupported operations and PromiseLike<number> only on this concrete class. Keep QueryShape internal. Export a small shared read-source guard/capability marker via core/provide. No regular provider needs then.

LQ retains a single content-independent generic signature. Represent its possible runtime objects with a common return alias such as `QuerySource<T> | WriteOnlyQuerySource<T>` so query methods remain universally available and TypeScript's Awaited can conservatively express a query object or numeric write result. Never type all LQ results as PromiseLike, infer operation kind from string literals, or promise that ordinary query await returns rows. Add compile-time fixtures for plain QuerySource assignment, count/toArray calls, generic output typing, conservative await typing, and a third-party QuerySource implementing no then. A structural superset does not provide static write/read discrimination.

### Single execution state

Store idle/running/completed/failed state plus chosen mode and one promise. Predicate-less count selects count mode and toArray selects rows mode. Install the pending promise synchronously before dispatching work in a microtask to prevent reentrant/concurrent duplicate execution. Success retains the affected count and optional detached snapshots. Rows mode serves count by cached row length. Count mode rejects later or simultaneous toArray requests with a distinct result-mode error. Failures are retained and never retried by consuming the same instance.

then delegates to count and forwards the standard fulfillment/rejection callbacks, resolving numeric values without resolving the source object itself. Promise.resolve, async return assimilation, repeated await, and Promise.all therefore trigger/share the same execution. Document this standard thenable behavior explicitly. Copies of cached row snapshots returned to consumers must not let caller mutation corrupt later cached results. Use existing snapshot utilities for supported provider values.

All other QuerySource methods throw an operation-specific unsupported-method error, even after completion. Include longCount, count(predicate), all element accessors, aggregate/materializer helpers, cast/ofType, and iteration. Reject unsupported method calls without consuming the idle instance or choosing a mode. Synchronous inspection such as owner access remains safe. A helper can configure a pending source without executing it.

### Read-source guard

Use an exported shared symbol/capability marker identifying write-only sources and an assertReadableSource(value, operation) helper. Avoid relying exclusively on instanceof, so imported/generated code and multiple entry bundles can cooperate. Legacy/third-party sources without the marker retain existing read behavior. Provider wrappers must forward the marker.

Apply guards before structural QuerySource detection, iterable probes, automatic materialization, or empty-source short circuits. Cover LQ base/join inputs and emitted chains, core from/MemQuerySource.from, join/groupJoin/leftJoin, selectMany-produced sources, set operations and sequence comparisons, Knex SQL/client fallback sources, IndexedDB materializeOther paths, and source-driven merge/insert. Validate statically supplied inputs at composition time. Validate callback-produced sources when the callback yields them, before consumption. Already executed write-only sources stay ineligible. Arrays returned explicitly by toArray are ordinary data.

### Grammar and lowering

Add update/insert/delete opening clauses to the shared grammar and parser. Use the existing placeholder-aware lexer, object expression parser, range scoping, primitive value bindings, and clause-index diagnostics. Do not treat member names or projection keys matching operation words as clauses.

Accepted forms are:

```ts
lq`update u in ${users} where u.id === ${id} select { age: u.age + 1 }`
lq`delete u in ${users} where u.archived`
lq`insert in ${users} select { id: ${id}, name: 'Ada' }`
lq`insert in ${users} from s in ${legacyUsers} where s.active select { id: s.id, name: s.name }`
```

Repeated where clauses compose in source order. Update/delete retain the original writable target and build match callbacks independently of read-derived roots. Update select is an object patch, insert select is a complete new record. Delete has no select. An insertion without from evaluates its object once at execution. A sourced insertion composes an ordinary read query, validates its readability, materializes selected records once, then dispatches one existing insert command. This deliberately reuses current CUD instead of introducing a SQL-specific insert-select contract. Source errors occur before dispatch, while insertion retains provider-specific guarantees.

Read expressions preserve existing primitive-only placeholders. CUD targets and insertion sources occupy structural placeholder positions. Object-array values clauses and object-valued interpolation are separate extensions. Update/delete joins, ordering, grouping, and continuations reject with focused diagnostics in the initial grammar.

### Engine binding and options

Add an optional shared target-bound CUD dispatch capability carrying command count/returning functions. The direct engine publishes it for its wrapped writable roots, including transaction-bound roots. Bind to the actual executor and original handle. LQ calls this capability rather than reconstructing an executor from owner or mutating rows itself. Providers can opt into a shared binding helper, but raw read roots and arrays are invalid write targets unless explicitly composed into a writable engine target.

This boundary preserves provider permissions and plugin behavior, including versioned and scoped lifetime guards. EFL may publish a compatible binding only when it defines the corresponding command/result lifecycle. Until then its sets reject unsupported direct CUD syntax rather than bypassing tracking or saveChanges. Initial integration is direct-engine roots over memory, Knex, and IndexedDB, plus capability-based future providers.

Export `writeOptions(source, options)` from the LQ entry as a synchronous helper accepting the common source type, validating the runtime write marker, and configuring a pending command in place. Options reuse the shared CUD fields, including expected cardinality, allowFullTable, and version where implemented. Configuration after execution begins rejects. Preserve unknown/unavailable options as explicit validation errors. The helper supplies no new terminal syntax or mandatory changes to QuerySource methods.

For update/delete without where, generate the empty object match so existing full-table guards run. Require allowFullTable through writeOptions to execute those commands. Never replace a missing predicate with an implicit always-true callback that bypasses empty-match checks. Explicit callbacks keep existing provider validation and matching rules. Returning modes preflight through the target capability before source evaluation/mutation wherever possible.

### Runtime, build plugin, and editor parity

Extend structural plans with a write operation descriptor, keeping read ops intact. Runtime plan.run creates the write-only source synchronously. Compile emission imports/uses a shared runtime construction helper with identical guards and no executing callbacks. Unsupported emission shapes fall back to the runtime tag. Target/source placeholder expressions are evaluated once during construction, and actual source reads/command calls remain deferred.

Do not pass newly constructed thenables through an async factory or Promise.resolve during lowering, because that would execute them immediately. Keep plugin compile-time validation provider-free with stub capability information, deferring dynamic source-kind/target capability checks to runtime.

Extend editor virtual query/type checking to bind update target variables and insertion source variables, check selected patch/insert property names where type information exists, and share structural diagnostics. Update grammar artifacts through existing emit scripts and LQ version stamping. Coordinate receiver-projection work so any supported object shorthand uses the shared object parser without introducing inconsistent CUD grammar.

### Documentation and provider coverage

Add docs-site /lq/writes and update syntax/quickstart/build-plugin/editor guidance, search, snippets, core/LQ READMEs. Show count/toArray/await, cached-mode ordering, retained failures, new-command retries, forbidden methods and subqueries, explicit returned-row reuse, writeOptions, and scoped transaction targets. State that ordinary query await does not execute and that type information cannot decide template operation kind.

Test all source-consuming boundaries in memory, Knex, and IndexedDB. The planned Google Sheets adapter must import the same guard before fetching/reading another source, with its normal capability failures preserved. No new provider-specific write implementation is introduced by this DSL change.

## Risks / Trade-offs

- A class can structurally satisfy QuerySource while mutating on toArray. Shared eager source guards prevent hidden writes through unrelated operators.
- Thenable assimilation happens in async returns as well as await. Synchronous construction and explicit tests prevent accidental eager execution.
- Count-first execution cannot later produce exact row snapshots. A stable result-mode error preserves one execution without hidden reads or writes.
- Shared owner identity can conceal transaction scope. Target-bound dispatch preserves the actual executor and settlement checks.
- Cached failures do not imply remote exactly-once delivery. Retry/new-command examples must respect provider indeterminate-outcome behavior.
- Source-driven inserts materialize input rows. Document memory cost and existing provider insertion guarantees without claiming SQL pushdown.

## Migration Plan

Deliver shared class/guards and direct bindings before enabling CUD lowering. Update all current provider ingestion boundaries in the same change to prevent accidental consumption. Introduce the common LQ return alias with compatibility fixtures and document conservative await typing. Regenerate editor artifacts and verify plain read behavior and repeatable read terminals remain compatible. Existing stored data needs no migration.
