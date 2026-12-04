# Tasks

## 1. Inspector/render agreement for operators (wiring, no colors)

- [ ] 1.1 Diagnose why the `lq` operator scope/token reported by Inspect Scopes loses to the TS error styling at render (injection precedence/selector, semantic overlay, theme fallback order) and fix the wiring with zero hardcoded colors, verified by F5 Inspect in the reporter's theme showing rendered color == reported token's color, semantic tokens on and off.
- [ ] 1.2 Widen `DocumentSelector` with `javascriptreact` and injection `injectTo` with JSX scopes, verified by a `.jsx` fixture test asserting `>` carries the `lq` operator scope/token and the injection doc includes the JSX target.
- [ ] 1.3 Fix the extension-host push loop bound (`i + 5 <= data.length`) so the final token is never dropped, verified by a single-operator-token test asserting the builder receives it.

## 2. Ship the TS Server plugin (diagnostics live)

- [ ] 2.1 Emit the compiled plugin entry (`src/index.ts` bundle) into `generated/vscode-lq/` from `emit:vscode` and keep the manifest `typescriptServerPlugins` entry resolvable, verified by a test that loads the shipped bundle's `create()` and by `check:grammars` failing while plugin files or the declaration are missing/stale.
- [ ] 2.2 F5/install verification: bad `lq` template shows the verbatim runtime diagnostic in Problems, clean template shows none, verified by manual F5 checklist recorded in the change (stock VSCode, workspace TS version, no manual plugin flags).

## 3. Hover/completion scope decision

- [ ] 3.1 Register hover for single-`from` range-variable members reusing `makeTemplateResolver` (member type + binding), or record the named completion follow-up if deferred, verified by hover test (`u.age` → `number`) or by the follow-up reference in the spec delta.
- [ ] 3.2 Register completion items for element-type members at `u.` positions, or explicitly defer with the follow-up change named, verified by completion test or follow-up reference.

## 4. Generic result-type vs select projection (lang-serv, program-backed)

- [ ] 4.1 Thread the `lq<...>` verbatim generic text through `findLqTemplates` (additive field, existing callers unaffected), verified by a test asserting `` lq<{ x: number }>`...` `` reports the generic while plain `` lq`...` `` reports none.
- [ ] 4.2 Compare the declared generic shape against the terminal `select` projection via the TS checker (missing/extra keys, incompatible member types named in the message), silent when no generic or no program, verified by `` lq<{ x: number }>`select { y: 42 }` `` flagging and `` lq<{ y: number }>`select { y: 42 }` `` + no-generic staying clean.

## 5. Integration

- [ ] 5.1 Re-emit `generated/vscode-lq/*`, run editor mocha + `check:grammars` + root checks, verified all green.
