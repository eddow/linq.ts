# Tasks

## 1. Vocabulary single-source

- [ ] 1.1 Extend `GRAMMAR_DEF` in `packages/lq/src/grammar-def.ts` with expression sections (literals, operators, calls, member/object shapes) + pure builder helpers, verified by importing the def and asserting the new keys exist.
- [ ] 1.2 Add unit coverage in `packages/lq/tests/` that every `expression-language` call/operator name appears in the new vocabulary, verified by `mocha` on the new test.

## 2. Static grammar derivation

- [ ] 2.1 Derive `getTextMateGrammar()` repository + `getMonarchDef()` tokenizer from the new vocabulary with strings→placeholder→call→keyword→member→operator→punctuation ordering, verified by matching `g.key != 'Finance'` and `{ dept: g.key, n: g.count() }` fixture spans to expected scopes.
- [ ] 2.2 Add member-position guard so `u.where` never matches the clause rule in the static grammar (parity with `extension.ts` `prev === '.'` + `parser.ts` check), verified by a `where u.where > 0` fixture test on the grammar output.

## 3. Editor emission + semantic tokens

- [ ] 3.1 Rewrite `apps/editors/scripts/emit-vscode.ts` `templateBody` to read the repository from `getTextMateGrammar()` (no literal lists) and extend `check-grammars.ts` to assert the new entries + version, verified by `emit:vscode` + `check:grammars` passing.
- [ ] 3.2 Extend `apps/editors/src/extension.ts` legend (`string/number/operator/property/method` + `declaration` modifier) and `computeSemanticTokens()` to emit expression tokens from the shared vocabulary (removing the `GRAMMAR_CLAUSES` copy), verified by `ls.test.ts` asserting tokens for `g.key != 'Finance'` and `{ dept: g.key, n: g.count() }`.
- [ ] 3.3 Add placeholder-ordering fixtures (`where g.key != ${threshold} && ...`, `where u.where > 0`, mixed string/placeholder) asserting placeholder-before-operator ordering and opaque placeholders, verified by grammar + semantic-token tests.
- [ ] 3.4 Re-emit `generated/vscode-lq/*` artifacts and verify `lq.tmLanguage.json` + `lq.injection.tmLanguage.json` contain the new scopes and no hand edits remain.

## 4. Placeholder-aware checking (lang-serv, single-from only)

- [ ] 4.1 Resolve `in ${src}` element type via the TS program and bind the range var in `where`/`orderby`/`select` fragments; report unknown members with verbatim runtime strings, verified by a `u.nam` fixture with `users: User[]` yielding the runtime-identical message.
- [ ] 4.2 Add comparison operand-type checking (member type from TS vs literal/placeholder side; value-position `${...}` always opaque/skipped), verified by `u.age != 'Finance'` flagging `number` vs `string` while `u.age != ${threshold}` stays clean.
- [ ] 4.3 Document the single-`from` scope boundary (group `g.key`/`g.count()` sentinels, join/multi-source out of scope) in the spec + follow-up note, verified by review of the delta text.

## 5. Integration

- [ ] 5.1 Run the affected suites (`packages/lq` mocha via root script, `apps/editors` mocha, `check:grammars`) and verify all green.
