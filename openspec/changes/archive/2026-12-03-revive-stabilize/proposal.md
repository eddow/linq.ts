# Proposal: revive-stabilize

## Why

The working tree is ~19 months dormant (last commit 2025-04-29) and does not compile: a half-finished `GivenDbValue/VariableDbValue` → `DbAtom/DbVariable` rename left `core` (10 tsc errors in `parse.ts`) and `prov-knex` (stale imports, `protected source` access, stale `dist` types) broken, and `mocha+tsx` fails on Node 26. No change can be implemented or verified until the tree is green.

## What Changes

- Finish the `DbAtom`/`DbVariable` rename in `packages/core/src/parse.ts` and `packages/prov-knex/src/engine.ts` (drop generics, pass `variableMap`, fix `Object.entries` unknown casts).
- Expose the Knex handle in `BaseQuerySource` (protected accessor) so `KnexQuerySource` compiles without reaching into `protected source`.
- Rebuild `@linq.ts/core` `dist` before typechecking `prov-knex`; fix `tsup` export map (`.js` vs `.mjs`) and `gitignore dist/`.
- Repair test runner: pin Node 20 for now (documented) or migrate `mocha+tsx+yargs` incompatibility so `pnpm test` passes on sqlite.
- Un-`private` prov-knex decision recorded; commit untracked `docs/`, `operations.ts`, `utils.ts`.

## Capabilities

### New Capabilities
- None — pure repair, no spec-level behavior change.

### Modified Capabilities
- None — behavior is unchanged; specs are skipped for this change.

## Impact

- Code: `packages/core/src/parse.ts`, `packages/core/src/lx-types.ts`, `packages/core/src/nodes.ts`, `packages/prov-knex/src/engine.ts`, `packages/prov-knex/src/index.ts`, `tsup` configs, `.mocharc.json`, `.gitignore`, `package.json` scripts.
- No API change; Array and Knex semantics must remain byte-identical post-fix (verified by existing tests).
- Unblocks the two stacked changes (`knex-expression-compiler`, `query-language-parity`).
