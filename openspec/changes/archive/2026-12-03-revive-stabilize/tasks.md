# Tasks: revive-stabilize

## 1. Core rename completion

- [x] 1.1 Fix `packages/core/src/parse.ts` generics and `toDbValue` arity and verify `tsc --noEmit -p packages/core/tsconfig.json` passes
- [x] 1.2 Add `mapObject` typing guard in `utils.ts` and verify core unit tests compile

## 2. Knex provider repair

- [x] 2.1 Replace `GivenDbValue→DbAtom`, `VariableDbValue→DbVariable` in `engine.ts`, fix `Object.entries` unknown casts, and verify `tsc --noEmit -p packages/prov-knex/tsconfig.json` passes
- [x] 2.2 Expose protected Knex handle on `BaseQuerySource` and update `KnexQuerySource` call sites, verified by tsc clean
- [x] 2.3 Rebuild `core` dist with `tsup` before typechecking `prov-knex` and verify `pnpm -r build` succeeds

## 3. Runner and hygiene

- [x] 3.1 Pin Node 20 (`.nvmrc`, docs note) or fix `mocha/tsx/yargs` ESM boot and verify `pnpm test` (mocha sqlite suite) is green
- [x] 3.2 Fix `tsup` export map (`.js` not `.mjs`), `gitignore dist/`, remove committed `dist/`, verify clean `git status` + fresh build
- [x] 3.3 Commit untracked `docs/`, `operations.ts`, `utils.ts` and verify `git status --short` shows only intended files
