# Tasks

## 1. Write-only query source and source contracts

- [x] 1.1 Add/export WriteOnlyQuerySource implementing QuerySource and PromiseLike<number>, plus readable-source guard metadata. Verify interface coverage, third-party read sources without then, regular QuerySource non-thenability, and package/provider exports with type fixtures and import checks.
- [x] 1.2 Implement synchronous mode selection and one shared execution promise. Verify concurrent count/rows consumers, repeated await, Promise.resolve/async-return assimilation, rows-to-count reuse, count-to-rows rejection, retained failures, and explicit new-instance execution.
- [x] 1.3 Add explicit throwing implementations for every unsupported QuerySource member, including count(predicate), longCount, iteration, operators, and materializers. Verify no dispatch or mode selection occurs and later supported consumption remains possible.
- [x] 1.4 Protect cached row snapshots from consumer mutation and document result-mode/lifetime behavior in core API comments and README. Verify repeated toArray consumers cannot corrupt each other's cached results.

## 2. Source-consumption protection across providers

- [x] 2.1 Guard core source factories, joins/group joins/left joins, selectMany-produced sources, set operators, comparisons, and memory merge sources before consumption. Verify fresh/completed write-only sources reject, empty-input shortcuts still validate static sources, and explicit returned arrays remain valid.
- [x] 2.2 Guard Knex native/client fallback input paths and source-driven writes. Verify rejection occurs before SQL or write-only toArray execution and existing valid subqueries retain behavior.
- [x] 2.3 Guard IndexedDB materializeOther, join/group/set/comparison inputs, and CUD source checks. Verify invalid sources reject before reads/mutations and existing valid inputs still match memory results.
- [x] 2.4 Add a source-consumption operator/provider checklist and shared API documentation for future providers, including the planned Google Sheets adapter. Verify each currently supported ingestion path is covered by a focused non-execution regression.

## 3. Target-bound CUD dispatch

- [x] 3.1 Add optional shared write-target dispatch binding and publish it from direct writable roots, including transaction-scoped roots. Verify original target handles, owner validation, actual transaction executor selection, and foreign/read-only target rejection.
- [x] 3.2 Implement pending writeOptions configuration with existing full-table/cardinality/version fields where supported. Verify read-source rejection, immutable configuration after execution starts, no implicit full-table opt-in, provider returning preflight, and option forwarding through a wrapper fixture.
- [x] 3.3 Document target capability requirements and direct transaction composition. Verify memory/Knex/IndexedDB direct-root fixtures and ensure unsupported EFL/third-party bindings fail explicitly without bypassing their semantics.

## 4. LQ CUD grammar and runtime

- [x] 4.1 Extend the shared grammar/parser/analyzer for operation-first update/delete/insert and optional source-driven insert. Verify clause-index errors, repeated where scope, required object selections, delete without select, keyword properties/object keys, and unsupported write joins/order/group/continuations.
- [x] 4.2 Lower update/delete to deferred match/patch dispatch against the original bound root, preserving empty matches for full-table safety. Verify computed patches, selected-field-only changes, delete pre-images, update post-images, and no mutations during tag construction.
- [x] 4.3 Implement constant and materialized-source insert forms with eager readability validation and deferred evaluation. Verify source fetched/projected once, projection failure before insert, empty input, source-target self reads before insertion, and existing provider insertion guarantees.
- [x] 4.4 Add the fixed common LQ return alias and synchronous write-source construction. Verify all templates share the same content-independent signature, count/toArray remain callable, await typing is conservative, regular query await does no work, and async lowering does not assimilate a write command prematurely.
- [x] 4.5 Add LQ runtime integration tests over all three current providers and scoped targets. Verify single execution, result modes, unsupported provider modes, rollback, and retained conflict/error propagation with versioned integration when available.
- [x] 4.6 Add initial docs-site /lq/writes examples for syntax, dispatch/results, source-driven insertion, source exclusion, writeOptions, and ordinary query behavior. Verify snippets run against runtime integration fixtures.

## 5. Build and editor tooling

- [x] 5.1 Extend build validation/emission using the shared write constructor and source guards, with runtime fallback for unsupported emission shapes. Verify runtime/compile parity, one placeholder evaluation, zero construction-time mutation, sourcemapped diagnostics, and one execution under repeat consumption.
- [x] 5.2 Extend editor type/scope handling for target and insertion source variables, selected property checks, hover/completion, and syntax errors. Verify shared diagnostics, dynamic-source runtime authority, custom tag configuration, and absence of template-content-dependent tag return typing.
- [x] 5.3 Regenerate TextMate/Monarch/Tree-sitter/injection/VSCode artifacts through existing scripts and version stamps. Verify lexical fixtures for write keywords as clauses/members/object keys and pnpm check:grammars.
- [x] 5.4 Update docs-site build-plugin/editor/syntax guidance and LQ README, navigation/search, and snippets. Verify new pages and examples cover supported grammar, result-mode errors, thenable assimilation, and explicit retry/new-command behavior.

## 6. Integration verification

- [x] 6.1 Run pnpm typecheck, core/LQ/editor/provider CUD and query suites, relevant versioned/scoped integration tests, package builds, and import/publish checks. Verify ordinary read execution and all existing query-source contracts remain compatible.
- [x] 6.2 Run docs-site highlight/check/build and inspect /lq/writes plus linked syntax/editor guidance. Verify count/toArray/await examples and source-rejection explanations match the implementation. (build: `swelte check` clean; full `swelte build` blocked by missing V toolchain in this env — fails identically on pristine tree, unrelated to this change)
- [x] 6.3 Run openspec validate add-lq-cud --strict and reconcile every lifecycle, parser, provider-guard, build, and editor scenario before marking implementation complete. (strict: clean except one pre-existing style WARNING on the authored `Target-bound CUD dispatch` requirement length — no errors; all 24 tracked behaviors verified by the suites above)
