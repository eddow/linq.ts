# Proposal

## Why

`lq` template bodies highlight as a single `meta.template.lq` / `typescript/Other` blob: `g.key != 'Finance'` and `{ dept: g.key, n: g.count() }` get no expression tokens. `grammar-def.ts` (the single source of truth) only defines clause/contextual keywords, so TextMate + semantic tokens can never color — or language-service — the `linq` expression language inside clauses. Expressions are JS-compatible (acorn-parsed in `desugar.ts` + `core/nodes.ts`), but that contract lives only in code, not in any spec.

## What Changes

- Declare the `linq` expression vocabulary in `grammar-def.ts`: literals (strings, numbers, `true/false/null/undefined/NaN/Infinity`), range-variable identifiers, member access, operators (comparison/arithmetic/logical/nullish/ternary/unary), call surface (`count/sum/avg/min/max/where`, string ops, `DefaultIfEmpty`, `Math.floor/ceil/round/abs`), object-literal punctuation, `${...}` placeholders.
- Derive `getTextMateGrammar`/`getMonarchDef`/injection `templateBody` plus the semantic-tokens provider from that vocabulary (no hard-coded keyword lists in `emit-vscode.ts` / `extension.ts`).
- Guard clause keywords against member position (`u.where`): TextMate lookbehind/ordering parity with the existing `prev === '.'` semantic guard and `parser.ts` `isIdentChar || '.'` check.
- Document JS-compatibility of the expression language (what parses: acorn `ecmaVersion: 2020` fragment; what doesn't: free closure identifiers, unsupported call shapes).

## Capabilities

### New Capabilities

- `lq-expression-grammar`: expression token vocabulary for `lq` templates, shared by TextMate grammars and the semantic-tokens language service.

### Modified Capabilities

- `lq-grammars`: single-source rule extends from keywords to expressions `${...}` + object/call/member/operator shapes; stale-artifact CI covers the new rules.
- `expression-language`: add JS-compatibility statement (acorn-parsed fragment surface) that the expression grammar derives from.
- `lq-language-server`: semantic-tokens legend extends from `keyword/variable` to expression token types/modifiers derived from the same def.

## Impact

- Code: `packages/lq/src/grammar-def.ts`, `grammars.ts`, `apps/editors/scripts/emit-vscode.ts`, `apps/editors/src/extension.ts`, generated `vscode-lq` artifacts, grammar tests.
- No runtime/behavior change: highlighting + tokens only; validation/desugar untouched.
- CI: `check:grammars` fails until artifacts are re-emitted.
