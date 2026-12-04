# Proposal

## Why

Three editor symptoms break the `lq` authoring loop. (1) A comparison `>` renders in red (error styling) while *Developer: Inspect Editor Tokens and Scopes* reports a non-error token for it — the rendered color contradicts the token analysis, whatever that token's theme color is. (2) There is no type checking, hover, or completion — the language server appears inactive or inexistent. Both trace to editor-packaging and grammar-wiring gaps in `apps/editors`, not to the query runtime: the `lq-expression-grammar` vocabulary and the TS Server plugin sources exist, but the packed VSIX never wires them to the editor surface. (3) A generic result-type mismatch is silently accepted: `` lq<{ x: number }>`select { y: 42 }` `` reports no diagnostic, although the declared output shape (`{ x: number }`) contradicts the selection (`{ y: 42 }`). Today `findLqTemplates`/`validateSource` see only the tag and body — the `<{...}>` type argument captured by `skipGenerics` is discarded, and `validateSourceBody`/`checkIdents` never compare the declared `Output` against the `select` projection. The fix must thread the generic through: `findLqTemplates` reports it, and the program-backed check compares it against the `select` shape via the TS checker (syntax-only validation stays as-is when no generic or no program is present).

## What Changes

- Make the rendered color of `lq` operator/punctuation tokens agree with what the token inspector reports: no hardcoded colors anywhere — fix the scope/semantic-token wiring (TextMate scopes, semantic token types, provider coverage, builder loop) so the theme colors the token exactly as its reported scope dictates, in any theme.
- Fix token-provider coverage gaps: extension-host `DocumentSelector` misses `javascriptreact` (and injection `injectTo` misses JSX scopes), so templates in `.jsx` files get raw-TS tokenization (red error color from the TS grammar) with no `lq` semantic overlay.
- Fix the semantic-token builder loop bound (`i + 4 < data.length + 1` drops the last token) and verify operator tokens reach the client.
- Package and load the TS Server plugin: `emit:vscode` ships the plugin entry (`src/index.ts` bundle) into `generated/vscode-lq/`, the manifest declares it loadable, and `check:grammars` fails while it is missing — restoring diagnostics (and deciding hover/completion scope explicitly).
- Register hover (and completion, or explicitly defer with the follow-up named) for single-`from` range-variable members; diagnostics keep reusing runtime error strings verbatim.
- Thread the `lq<...>` generic result-type argument through `findLqTemplates` and compare it against the `select` projection via the TS checker: `` lq<{ x: number }>`select { y: 42 }` `` MUST report a result-shape mismatch diagnostic (naming declared vs projected keys); no-generic and no-program cases stay silent as today.

## Capabilities

### New Capabilities

None — this change repairs wiring of already-specified behavior.

### Modified Capabilities

- `lq-grammars`: inspector/rendered-color agreement for `lq` operator/punctuation scopes (no hardcoded colors); selector + `injectTo` coverage including JSX; builder-loop correctness so operator tokens are emitted.
- `lq-language-server`: TS Server plugin MUST load from the packed extension (packaging contract); the `lq<...>` generic result type MUST be checked against the `select` projection (program-backed, silent when absent); hover/completion scope decided explicitly here instead of silently absent.
- `vscode-lq-extension`: single VSIX ships colouring AND a working TS Server plugin (plugin files present, enablement declared); F5 + install verification covers both.

## Impact

- Code: `apps/editors/src/extension.ts`, `apps/editors/scripts/emit-vscode.ts`, `apps/editors/scripts/check-grammars.ts`, `generated/vscode-lq/*` (regenerated), grammar tests, `ls.test.ts` / `typecheck.test.ts`.
- No runtime/behavior change to queries: highlighting + editor-service wiring only; validation/desugar untouched.
- CI: `check:grammars` extended to assert scope wiring, plugin files, and manifest entries; fails until artifacts are re-emitted.
- No color values are introduced by this change: the user's theme remains the sole authority on what any token looks like.

