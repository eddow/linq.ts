# Proposal

## Why

`linq.ts` currently offers only method syntax (`from(users).where(u => ...).select(u => ...)`).
C# developers expect query-comprehension syntax (`from … where … select …`); a
tagged-template `lq` default export closes that gap while reusing the existing
expression compiler (`parsePredicate`/`parseObject`/`parseScalarLambda`/`parseValue`)
and both providers (Array + Knex) unchanged. Build-time validation/compilation
and editor support follow in the same change so templates fail fast and stay typed.

## What Changes

- New package `@linq.ts/lq` with:
  - `"."` — runtime `lq` tagged-template tag returning lazy `QuerySource` (no new
    execution path; desugars to existing `where`/`select`/`orderBy`/`join`/`groupBy` calls).
  - `"./plugin"` — unplugin build plugin (vite/rollup/webpack/esbuild from one codebase):
    `validate-only` mode first, opt-in `compile` mode emitting equivalent method calls.
  - `"./grammars"` — pure builders (`getTextMateGrammar`, `getMonarchDef`,
    Tree-sitter rules source) generated from a single `grammar-def.ts`; node-only emit
    script writes the checked-in VSCode artifact (`generated/vscode-lq/`).
- New package `@linq.ts/lq-ls` — TypeScript Server plugin first, LSP wrapper second;
  infers `in ${src}` element types, propagates range-var types, completion/hover/
  diagnostics reusing runtime error strings.
- v1 clause slice: single `from v in ${src}` + `where*` + `orderby` + `select`.
  `join`/`group…by`/`let`/2nd-`from`/`into` parse to explicit "needs v2, use method
  syntax" errors in v1.
- Left join follows C#: `join … into g` + `from v in g.DefaultIfEmpty()` special-cased
  to `LEFT JOIN` (not a two-step `groupJoin`+`defaultIfEmpty` lowering).
- No `editors/` folder until `lq-ls` ships; the VSCode extension is a build artifact
  of `lq` (`generated/vscode-lq/`), published only with the LS.

## Capabilities

### New Capabilities

- `lq-v1-core`: `lq` tag entry, laziness, `${...}` placeholder roles, provider
  inference, v1 `from`/`where`/`orderby`/`select` desugaring.
- `lq-v1-diagnostics`: clause-index error reporting, unknown-var / free-identifier
  rejection, explicit v2-keyword errors in v1.
- `lq-v2-multi-source`: second-`from` (`selectMany`), `let` inline expansion.
- `lq-v2-join`: `join…on…equals…` (inner) and `join…into g` (`groupJoin`) mappings.
- `lq-v2-group`: `group…by…[into g]` plus `into` continuations with scope reset.
- `lq-v2-left-join`: `join…into g` + `from v in g.DefaultIfEmpty()` as `LEFT JOIN`.
- `lq-build-plugin`: unplugin `validate-only` + `compile` modes, static-analyzability
  fallback to runtime tag, compile≡runtime parity.
- `lq-grammars`: single-source grammar builders + emit script + checked-in generated
  artifacts + fixture parity test (grammar fixtures lex identically in `parser.ts`).
- `lq-language-server`: TS Server plugin + LSP wrapper, range-var type propagation,
  completion/hover/diagnostics for single-`from` queries in v1.

### Modified Capabilities

- None (purely additive; `core` and `knex` behavior unchanged — DSL desugars to
  existing methods and inherits existing provider errors).

## Impact

- New: `packages/lq`, `packages/lq-ls`; `core`/`knex` untouched (no imports from `lq`).
- Deps: `lq` runtime reuses `acorn` (already a `core` dep); `./plugin` peerDep on
  `unplugin`; `lq-ls` on `typescript`.
- Import boundary enforced: runtime `index.ts` never imports node-only `plugin.ts`.
