# Design

## Context

See proposal.md (Why). Current state, read from disk 2026-12-04. Core complaint: the inspector reports a non-error `lq` token for `>`, but the glyph renders with error styling — displayed color contradicts token analysis, in the user's theme. No color is prescribed by this change; the theme stays authoritative. Candidate causes for the mismatch:

- `packages/lq/src/grammar-def.ts` + `grammars.ts` emit the operator rule as `keyword.operator.lq` (longest-first alternation, so `>` IS tokenized — the red error styling is a fallback/wiring issue, not a missing match). No theme-color contributions exist, which is fine per se — but if the `lq` scope never wins over the underlying TS grammar's error scope for that span (injection selector/`injectTo` miss, semantic overlay absent), the glyph keeps the TS error color while the inspector shows the `lq` token.
- `apps/editors/src/extension.ts` `activate()` registers the semantic provider only for `typescript`, `typescriptreact`, `javascript` — `javascriptreact` missing; injection `injectTo` is `source.ts/tsx/js` only. A `.jsx` `lq` template gets raw-TS tokenization (error color from the TS grammar) with no `lq` semantic overlay.
- The push loop `for (let i = 0; i + 4 < data.length + 1; i += 5)` drops the final token whenever `data.length` is an exact multiple of 5 (which it always is): e.g. a lone `>` operator token never reaches the client, so the client falls back to TextMate-only coloring, which may lose to the TS error scope.
- The TS Server plugin (`src/index.ts` `create()`) is built by `tsdown` to `apps/editors/dist/`, but `emit:vscode` only bundles `src/extension.ts` → `generated/vscode-lq/dist/extension.js`. The plugin bundle never ships in `generated/vscode-lq/`, yet `package.json` declares `typescriptServerPlugins: [{ name: "lq-editors" }]`. TS Server resolves plugin modules by name from the extension dir — the name never resolves, so zero diagnostics, zero hover/completion, silently.
- The generic result type never reaches any checker: `skipGenerics` in `plugin.ts` consumes the `<{...}>` before the backtick to find the template start, then discards the text; `findLqTemplates` returns `{ start, end, body }` with no generic field, and neither `validateBody` nor `checkSingleFromTemplate` compares the declared `Output` against the `select` projection. `` lq<{ x: number }>`select { y: 42 }` `` therefore validates clean (verified by probe: diagnostics `[]` for the `from`-form; the bare-`select` form fails only on the missing-`from` shape rule, never on the shape mismatch).
- Hover/completion providers were never registered (`vscode-lq-extension` + `lq-language-server` specs name the follow-up but the last change shipped diagnostics-only while the spec still says "decided here").

## Goals / Non-Goals

**Goals:**

- Rendered `>`/`!=`/`&&` agree with the inspector in every host/theme combination (scope + semantic-token wiring, provider coverage, builder loop) — with zero hardcoded colors; the active theme decides every hue.
- A VSIX that actually loads the TS Server plugin, verified by a F5/install check that shows a diagnostic.
- Hover + completion scope explicitly shipped or explicitly deferred with the follow-up named.

**Non-Goals:**

- No new query syntax, no grammar vocabulary additions, no desugar/validation shape-rule changes (the generic check is editor-side, program-backed; runtime validation stays as-is).
- No separate LSP process — the TS Server plugin remains the delivery vehicle (per `vscode-lq-extension` spec).

## Decisions

1. **No hardcoded colors — fix the wiring the inspector already describes.** Rationale: the inspector reports the correct token; the renderer disagrees, so the bug is precedence/coverage (injection selector, `injectTo`, semantic overlay, builder loop), not a missing palette entry. Prescribing any color (even "foreground") would fight the user's theme. Alternative (contribute `tokenColors`/`semanticTokenColors`) rejected per user correction: the theme is the sole authority on hues.
2. **Widen selectors, don't add a second provider.** Add `{ language: 'javascriptreact' }` to the `DocumentSelector` and `source.jsx`/`source.js.jsx` to injection `injectTo`. Alternative (separate JSX provider) rejected: same tokenizer, one registration.
3. **Fix the push bound to `i + 5 <= data.length`.** Off-by-one is in the host bridge, not the tokenizer — `computeSemanticTokens` output is already correct (tests assert it). Alternative (rewrite with `SemanticTokensBuilder` chunking) unnecessary.
4. **Ship the plugin bundle from `emit:vscode`.** Bundle or copy `src/index.ts` (CJS) to `generated/vscode-lq/dist/lq-server-plugin.{js,d.ts}` and keep the manifest `name` resolvable from the extension dir (plugin `name` MUST be require-resolvable — either rename-safe file layout or a documented `node_modules` mapping; verify by loading it in a test host). Alternative (publish `@linq.ts/lq-editors` to npm so TS Server resolves it) rejected: the package is private by design, and the spec requires a self-contained VSIX.
5. **Register hover now; completion reuses the same resolver.** `makeTemplateResolver` already yields `ElementProps` — hover (`u.age: number`) is a thin provider over it; completion items are the prop names. If completion risk exceeds the change budget, ship hover + diagnostics and name the completion follow-up explicitly (satisfies the "decided here" requirement either way).
6. **Thread the generic, compare via the checker — never by string equality.** `findLqTemplates` gains the verbatim `<...>` text (backwards-compatible additive field; existing callers ignore it). The program-backed check resolves the generic's type node and the `select` projection shape through the TS checker and compares structurally (missing keys, extra keys, incompatible member types). Rationale: string comparison would false-positive on `Array<X>` vs `X[]`, whitespace, or aliased names; the checker already exists in the plugin path. No-program / no-generic → silent (same conservative fallback as `makeTemplateResolver`). Alternative (parse-time check in `desugar.ts` without a program) rejected: the generic is a TS type, unresolvable without the checker; runtime `Output` is phantom (`lqTag<Output = unknown>` never reads it at runtime).

## Risks / Trade-offs

- [Rendered color still disagrees with inspector] → verify with Inspect Scopes in the reporter's theme during F5 (semantic on and off); agreement — not any expected hue — is the acceptance check.
- [Plugin name resolution differs per TS version] → pin verification to workspace TS version + bundled TS; `enableForWorkspaceTypeScriptVersions: true` already declared.
- [`source.jsx` scope name varies] → verify with Inspect Scopes in a `.jsx` file during F5; keep `source.js` entry regardless.
- [Stale artifacts regress silently] → `check:grammars` asserts scope wiring, plugin files, manifest entries, and selector coverage.

## Migration Plan

1. Land code + regenerated `generated/vscode-lq/*` in this change; re-run `emit:vscode` + `check:grammars` + editor mocha.
2. Rollback = revert + re-emit (artifacts generated, never hand-edited).
