# Tasks

## 1. lq package scaffold + v1 core

- [x] 1.1 Scaffold `packages/lq` (`index.ts` runtime tag, `parser.ts`, `keywords.ts`,
  `grammar-def.ts`, `grammars.ts`, `plugin.ts`, tsdown entries `"."`/`"./plugin"`/`"./grammars"`)
  and verify `pnpm build` emits all three entries.
- [x] 1.2 Implement clause-boundary lexer + `${i}` marker interleave + v1 desugar
  (`from`/`where*`/`orderby`/`select` → existing method calls, template cached by
  `strings` identity) and verify `lq`from u in ${users} where u.age > 25 select u.name``
  matches method-syntax rows on Array.
- [x] 1.3 Implement placeholder binding (value placeholders → `DbAtom` bound params;
  sources structural; whole-lambda/object params rejected) and verify Knex emits `?`
  bindings with no value interpolation, matching Array rows.
- [x] 1.4 Implement `lq-v1-diagnostics` (clause index + fragment text; v2 keywords →
  explicit method-syntax error; unknown var / free identifier) and verify each error
  message names its clause.
- [x] 1.5 Add `lq-v1-core` + `lq-v1-diagnostics` parity tests (Array + sqlite Knex:
  lazy, where-chain, orderby mix, select shapes, bound params, error messages) and
  verify `pnpm test` passes.

## 2. v2 multi-source (lq-v2-multi-source)

- [x] 2.1 Implement `let` inline expansion and 2nd-`from` over `outerVar.member`
  (`selectMany`) and verify against method-syntax equivalents (Array; Knex keeps its
  existing `selectMany` unsupported error).

## 3. v2 join (lq-v2-join)

- [x] 3.1 Implement `join…on…equals…` (plain → `join`) and `join…into g`
  (→ `groupJoin`) via `parseValue(scope)` + `parseJoinResult`/`parseGroupJoinResult`
  and verify inner + grouped joins match method syntax on both providers.

## 4. v2 group (lq-v2-group)

- [x] 4.1 Implement `group…by…[into g]` + `into` scope-reset continuations and verify
  grouped aggregates match method syntax on both providers.

## 5. v2 left join (lq-v2-left-join)

- [x] 5.1 Implement `DefaultIfEmpty()` left-join special-case
  (`join…into g` + `from v in g.DefaultIfEmpty([${dft}])` → `LEFT JOIN`) and verify
  unmatched outers survive with null/default fields on both providers.

## 6. Build plugin (lq-build-plugin)

- [x] 6.1 Implement unplugin `validate-only` mode (finds `` lq`…` ``, parses with
  `lq/parser`, fails build with clause-index diagnostics) and verify a typo'd
  template fails `vite build` with the runtime-identical message.
- [x] 6.2 Implement opt-in `compile` mode (emits `from(…).where(…).select(…)` +
  sourcemaps; non-static templates fall back to runtime) and verify
  `compile ≡ runtime` parity tests pass on both providers.

## 7. Grammars (lq-grammars)

- [x] 7.1 Implement `getTextMateGrammar`/`getMonarchDef`/Tree-sitter rules source +
  `scripts/emit-vscode.ts` writing version-stamped `generated/vscode-lq/` and
  verify `check:grammars` CI fails on stale artifacts.
- [x] 7.2 Add grammar fixture parity tests (every fixture lexes identically in
  `parser.ts`, incl. `u.where` member case) and verify they pass.

## 8. Language server (lq-language-server)

- [x] 8.1 Scaffold `packages/lq-ls` (TS Server plugin locating `` lq`…` ``, clause
  ranges from `lq/parser`, `in ${src}` type inference, single-`from` range-var
  propagation) and verify hover/completion inside `where`/`select` fragments.
- [x] 8.2 Implement diagnostics reusing runtime error strings verbatim + LSP wrapper
  for non-VSCode editors, and verify `u.nam` reports the runtime-identical message.

## 9. Integration

- [x] 9.1 Enforce import boundary (`"."` never imports node-only `plugin.ts`),
  wire workspace builds/tests/CI (`check:grammars`, compile≡runtime parity), and
  verify full `pnpm build && pnpm test` green.
