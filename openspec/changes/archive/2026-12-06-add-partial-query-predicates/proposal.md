# Proposal

## Why

Read predicates currently require functions while CUD matching already accepts partial objects. Consistent partial-object matching makes field-based reads concise across memory, Knex, and IndexedDB and provides a useful foundation for entity lookups.

## What Changes

- Introduce the shared predicate form `((entry: Entry) => boolean) | Partial<Entry>` and apply it to every unary read predicate, including optional and default-returning overloads.
- Cover filtering, first/single/last families, any/all, count/longCount, and synchronous whereIndexed/skipWhile/takeWhile where exposed.
- Support partial matching in all three providers and their derived, grouped, synchronous, and client-evaluated paths, preserving existing function behavior.
- Define conjunction, undefined omission, null matching, empty match, value comparison, and provider limitations explicitly.
- Document the full operator inventory, examples, defaults, and provider behavior in docs-site.

## Capabilities

### New Capabilities

### Modified Capabilities

- `query-filtering`: Shared partial-object predicate semantics and synchronous predicate helpers across all three providers.
- `query-element-access`: Partial predicates for first/single/last and their default-returning variants.
- `query-quantifiers`: Partial predicates for any and all.
- `query-aggregations`: Partial predicates for count and longCount.

## Impact

Core query contracts and exports, memory pipelines and operations, shared OrDefault helpers, Knex SQL and client-row query sources, IndexedDB source/operation/key-range integration, provider and type tests, and docs-site filtering, aggregation, provider guidance, snippets, and search metadata. Existing CUD semantics remain the reference for matching. Entity-engine implementation and new get/select lookup APIs are outside this change.
