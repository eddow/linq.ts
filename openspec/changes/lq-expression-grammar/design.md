# Design

## Context

See proposal.md (Why). Current state: `packages/lq/src/grammar-def.ts` holds `clauses/contextual/directions/placeholder`; `grammars.ts` builds `repository={placeholder,clause,contextual}`; `apps/editors/scripts/emit-vscode.ts` copies that into injection `templateBody`; `apps/editors/src/extension.ts` emits only `keyword+variable` semantic tokens. Expressions inside clauses are JS-compatible by construction (`desugar.ts` `checkIdents`/`collectIdents` + `makeLambda` via `acorn` `ecmaVersion: 2020`; `core/nodes.ts` `parseExpression` handling binary/logical/unary/ternary/call/member/object/template-literal nodes), but nothing in `grammar-def.ts` describes them, so neither highlighter path can tokenize `g.key != 'Finance'` or `{ dept: g.key, n: g.count() }`.

## Goals / Non-Goals

**Goals:**

- One expression vocabulary in `grammar-def.ts` feeding TextMate, Monarch, injection grammar, and semantic tokens.
- TextMate/static path and semantic/dynamic-tag path stay in parity (same spans, same member-guard).

**Non-Goals:**

- No runtime, validation, or desugar changes — highlighting + tokens only.
- No full JS grammar inside templates (no regex-literal disambiguation, no TS type syntax); best-effort expression shapes only.
- No completion/hover changes beyond token legend extension.

## Decisions

1. **Extend `GRAMMAR_DEF`, don't fork it.** Add `expressions: { literals, operators, calls, memberPattern, objectPunctuation }` sections + builder helpers (`expressionTokenPatterns()`) so `grammars.ts` and `extension.ts` both derive regexes from one place. Alternative (hand-written regexes in `emit-vscode.ts`/`extension.ts`) rejected: that's the drift that caused this bug.
2. **Order TextMate rules: strings → placeholders → calls → keywords → member → operators → punctuation.** Strings AND placeholders first so `!=` inside `'...'` or `${...}` never matches; placeholders stay opaque (never recursively tokenized — matches the existing `findLqTemplates` raw-backtick + `splitPlaceholders` one-level-nesting limitation). Member rule with lookbehind `(?<![.\w$])` for keywords, or place member-access pattern before bare keywords. Semantic provider already guards `prev === '.'`; mirror it with regex ordering + lookbehind, and extend the `u.where` parity test to the static grammar.
3. **Reuse `maskStrings()` semantics for strings, not a naive quote regex.** `parser.ts`/`desugar.ts` already define string masking (quotes + escapes + `${}` in backticks); the TextMate string patterns must match that (single/double/backtick with escapes) so clause splitting and coloring agree.
4. **Call surface = `nodes.ts` supported calls, not all JS.** `count/sum/avg/min/max/where` (incl. `items.where(..).count()`), string ops (`contains/startsWith/endsWith/toUpperCase/toLowerCase/trim/substring/replace/concat/indexOf/length`), `DefaultIfEmpty`, `Math.floor/ceil/round/abs`. Anything else stays `variable`/`property` — highlight what we translate, per `expression-language` spec.
5. **Semantic legend extension: `string, number, operator, property, method` + `declaration` modifier for range vars** (e.g. `from u` declares `u`). Keep `keyword/variable` names stable so existing themes don't break; add new types alongside.
6. **`emit-vscode.ts` stays a pure writer.** It reads `getTextMateGrammar()` repository entries for `templateBody` (no literal clause lists, no `GRAMMAR_CLAUSES` copy in `extension.ts` — import from `@linq.ts/lq/grammars` or a shared chunk instead of the current copy-paste).
7. **Placeholder-aware checking reuses runtime validators, adds TS types only for single-`from`.** `in ${src}` element-type inference goes through the TS program (`typeChecker.getTypeFromTypeNode` / array element access on the `${...}` expression); expression fragments are checked with the existing `collectIdents`/`checkIdents` + `parseExpression` machinery, extended with a TS-type environment so unknown members and comparison operand mismatches surface as diagnostics with verbatim runtime strings. Value-position placeholders (`!= ${threshold}`) are opaque spans per `splitPlaceholders` — never checked, never interpolated. Group aliases (`g.key`/`g.count()` via `__key`/`__items` sentinels), join/multi-source scoping stay out of scope (follow-up).

## Risks / Trade-offs

- [TextMate single-line `begin` + lookbehind support] → verify against vscode-textmate's Oniguruma subset; fall back to rule ordering (member before keyword) if a lookbehind is unsupported.
- [Bare-identifier over-coloring: every `g` looks like a variable] → acceptable: range-var detection is positional (`from <var>`, `join <var>`, `into <var>`); elsewhere any bare ident is `variable.other.lq` only when it matches a declared range var in that template, else default. Semantic provider can do this precisely; static grammar colors bare idents conservatively.
- [`${...}` inside template-literal placeholders vs outer scan] → keep the documented limitation (`findLqTemplates` raw-backtick rule); expression grammar operates on the body after placeholder extraction, same as `splitPlaceholders`.
- [Stale artifacts] → `check:grammars` extended to assert new repository entries + legend; no silent drift.

## Migration Plan

1. Land vocabulary + builders + `emit:vscode` + semantic provider + tests in one change; re-emit `generated/vscode-lq/*`.
2. Rollback = revert + re-emit (artifacts are generated, never hand-edited).

## Open Questions

None — JS-compatibility confirmed by user; `acorn ecmaVersion: 2020` is the compatibility ceiling.
