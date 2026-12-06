# Proposal

## Why

LQ currently describes reads while direct CUD requires method syntax. Operation-first write clauses and a write-only query source can expose the same count/toArray surface while preserving explicit mutation semantics and preventing accidental writes through subquery consumption.

## What Changes

- Add `update u in ${target} where ... select { changes }`, `delete u in ${target} where ...`, `insert in ${target} select { values }`, and source-driven `insert in ${target} from s in ${source} where ... select { values }`.
- Add WriteOnlyQuerySource implementing QuerySource, supporting count/toArray, rejecting read/composition methods, and implementing PromiseLike<number> for await-as-count.
- Execute each write-source instance once, cache its pending/completed result or rejection, and enforce count/rows result-mode compatibility.
- Keep ordinary QuerySource non-thenable and repeatable. LQ returns one common static API without inferring operation kind from template text.
- Reject write-only sources at every query/source ingestion boundary, including joins, set operations, and source-driven writes, even after execution.
- Lower writes through target-bound CUD engine execution so transactions, version checks, and provider constraints remain effective.
- Extend runtime/build parsing, generated grammars, editor validation/completion, and docs-site with the same write grammar and diagnostics.

## Capabilities

### New Capabilities

- `write-only-query-source`: Single-execution write source lifecycle, result modes, thenability, unsupported methods, and source-consumption exclusion.
- `lq-cud`: Operation-first CUD grammar, deferred lowering, writable bindings, result semantics, and write options.

### Modified Capabilities

- `lq-v1-core`: Common tag signature, read/write construction, and source eligibility while preserving existing read behavior.
- `lq-build-plugin`: CUD compile/runtime parity and lazy construction.
- `lq-grammars`: Write keywords, contextual boundaries, and generated editor artifacts.
- `lq-language-server`: Write clause target/field feedback and shared diagnostics.

## Impact

Core query/CUD contracts and exports, a write-only source class, source guards in memory/Knex/IndexedDB, direct-engine target bindings, LQ parser/analyzer/runtime/build emission, editor type/grammar tooling, focused provider tests, and docs-site. Coordinate source guard support with the planned Google Sheets adapter and command metadata with versioned/EFL changes. Initial CUD syntax covers insert/update/delete; write joins, upsert/merge syntax, returning projection clauses, and new read-query caching are outside this change.
