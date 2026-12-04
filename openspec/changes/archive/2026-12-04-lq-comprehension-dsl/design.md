# Design

## Context

See proposal.md (Why). Current state: `packages/core` owns `QuerySource`,
expression compiler (`parse.ts`/`nodes.ts` over acorn → `DbValue`), and both
consumers reuse it; `packages/knex` lowers `DbValue` to parameterized SQL.
The DSL adds no new execution or SQL lowering — it desugars template clauses to
the existing method calls. `core` must never import `lq`.

## Goals / Non-Goals

**Goals:** C#-faithful comprehension syntax in three version slices; one parser
shared by runtime/plugin/grammars/LS; build plugin + grammars + LS as defined in
specs.

**Non-Goals:** Compile-time type inference of template output (v1 returns lazy
`QuerySource<any>` unless annotated); bare-ident table sources without `${...}`
(deferred to scope-object design); terminals or `take`/`skip`/`distinct` clauses
inside the string (method syntax outside, C#-faithful).

## Decisions

1. **Placeholder markers, not variable capture.** Interleave `strings` with
   `\0${i}\0` markers; value placeholders lower to `DbAtom(values[i])` so Knex
   emits `?` bindings and the free-identifier rejection stays intact. Sources in
   `in` position consumed structurally. Alternative (inline literal text) rejected:
   violates `provider-knex` "never interpolate values".
2. **Clause-boundary lexer, not split.** Keywords match only at clause position
   (start or after complete `Expr` + whitespace), outside parens/brackets/strings/
   templates; `on…equals…` splits on top-level `equals`. Rejects naive
   `split('where')` which breaks on `u.where`.
3. **Fragment reuse via lambda wrapping.** Each `Expr` wrapped as
   `u => (<frag>)` source and fed to existing `parsePredicate`/`parseObject`/
   `parseScalarLambda`/`parseValue(scope)` — no new expression compiler, Knex
   lowering untouched, boolean PUA round-trip inherited.
4. **Values-dictate-provider (option A).** `Input[]` → Array chain;
   `QuerySource`/`SubQuerySource` → continue its chain (enables composition over
   existing queries); mixed-provider errors unchanged. `lq.for(provider)` deferred.
5. **`let` by inline expansion; `DefaultIfEmpty` by special-case.** Inline `let`
   avoids tuple-carry `select`s that change Knex SQL shape; the
   `join…into g` + `from v in g.DefaultIfEmpty()` pair lowers directly to the
   existing `mode:'left'` join (Knex single `LEFT JOIN`, Array null-extended hash
   join) instead of a lossy two-step lowering.
6. **One package, three entries for `lq`.** `"."` (neutral, never imports node-only
   code), `"./plugin"` (node-only, `unplugin` peerDep), `"./grammars"` (pure
   builders). Enforced by entry config + import-boundary test. Split into
   `@linq.ts/unplugin-lq` later only if install weight forces it.
7. **Template cache by `strings` identity.** `WeakMap<TemplateStringsArray, plan>`
   so hot queries skip lex/parse; values still flow per call.
8. **TS Server plugin before LSP.** Zero editor config for VSCode; LSP wrapper
   reuses the same server for Neovim/Helix/Zed. Both import `lq/parser` for clause
   ranges; diagnostics reuse runtime strings verbatim.
9. **Extension as artifact, not project.** `scripts/emit-vscode.ts` (node-only)
   writes version-stamped `generated/vscode-lq/` (manifest + `tmLanguage.json` +
   tiny client). No `editors/` folder until `lq-ls` ships; colors-only extension
   not worth marketplace overhead.

## Risks / Trade-offs

- [Risk] Transparent identifiers (multi-`from`/`into` scope reset) mis-lowered →
  restrict v2 2nd-`from` to `outerVar.member`; `into` scope-reset covered by dedicated tests.
- [Risk] Plugin/runtime divergence → `compile ≡ runtime` parity tests in one CI job; non-static templates fall back to runtime.
- [Risk] TextMate regex vs real lexer drift → fixture parity test (every grammar fixture lexes identically in `parser.ts`).
- [Risk] LS false positives on `any`/generic sources → v1 single-`from` only, conservative `unknown` fallback, never block builds.

## Migration Plan

Additive only: `packages/lq`, `packages/lq-ls` are new; `core`/`knex` untouched.
Rollback = stop importing `lq`; method syntax unaffected. VSCode artifact published
only when `lq-ls` lands.

## Open Questions

None blocking specs or task breakdown; v3 scope-object design (`from u in users`
bare idents) deferred until v2 ships.
