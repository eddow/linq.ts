# @linq.ts/lq-editors (private — never on npm)

Editor support for `lq` templates: a VSCode extension (`linq-ts.lq` on the
Marketplace / OpenVSX) that ships TextMate colouring + TS Server diagnostics
in one VSIX. Distributed via editor channels only.

## Layout

- `src/index.ts` — TypeScript Server plugin factory (`export default init`
  with `create(info)` proxying `getSemanticDiagnostics`). Tag resolution:
  `tsconfig.json` plugin entry `tagName` > VSCode `lq.tagName` (forwarded via
  `onConfigurationChanged`) > `"lq"`.
- `src/extension.ts` — VSCode extension host entry: a
  `DocumentSemanticTokensProvider` that colours the configured tag inside
  TS/TSX/JS by re-scanning with `findLqTemplates(source, tag)`. Bundled by
  `emit:vscode` to `generated/vscode-lq/dist/extension.js` (CJS-in-`.js` for
  vsce's entrypoint check; keep the semantic-tokens legend at
  `tokenTypes: ['keyword', 'variable']` so `computeSemanticTokens` indices
  stay aligned).
- `scripts/emit-vscode.ts` — single writer for `generated/vscode-lq/`:
  `package.json` manifest, `lq.tmLanguage.json`, `lq.injection.tmLanguage.json`
  (`injectTo: source.ts/tsx/js`, default tag), `language-configuration.json`,
  plus the esbuild-bundled `dist/extension.js`. All stamped with `LQ_VERSION`.
- `scripts/check-grammars.ts` — CI freshness gate (`pnpm check:grammars`):
  diffs the standalone grammar + manifest + injection grammar + language
  config + extension bundle.

## Workflows

```sh
# regenerate + verify the packed extension dir
pnpm --filter @linq.ts/lq-editors emit:vscode
pnpm check:grammars

# F5: `.vscode/launch.json` → "F5: LQ Extension Host" opens
# apps/editors/generated/vscode-lq in an Extension Development Host.
# Verify: Developer: Inspect Editor Tokens and Scopes shows
# keyword.clause.lq / variable.other.placeholder.lq; set
# "lq.tagName": "linq" in the test workspace to check custom tags.

# pack + install dry-run (vsix lands in gitignored `dist/`)
pnpm --filter @linq.ts/lq-editors pack:vsix
code --install-extension apps/editors/dist/linq-ts.vsix
# expect: no missing-main/languages/grammar-path errors; Marketplace page
# renders as linq-ts.lq with colouring + diagnostics live.
```
