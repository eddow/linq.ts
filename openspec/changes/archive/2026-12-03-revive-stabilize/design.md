# Design: revive-stabilize

## Context

Current state: `DbValue` lost its generic param in `lx-types.ts` but `parse.ts` still uses `DbValue<any>` and calls `toDbValue(x)` with 1 arg (needs 2). `engine.ts` still imports deleted `GivenDbValue/VariableDbValue`. `KnexQuerySource` accesses `protected source`. `core/dist` is stale so `prov-knex` tsc resolves `any`. `mocha` fails to boot under Node 26 + `tsx@4.19.3` (`require is not defined in yargs`).

## Goals / Non-Goals

**Goals:**
- `pnpm -r build` (tsup) succeeds, `tsc --noEmit` clean per-package, `pnpm test` green on sqlite.
- Zero semantic change: Array + Knex results identical before/after (modulo bugfix of swapped boolean markers already in tree).

**Non-Goals:**
- No new query operators, no SQL feature work (deferred to stacked changes).
- No package rename or publish automation.

## Decisions

- Keep new names `DbAtom`/`DbVariable` (clearer than Given/Variable); update all call sites rather than revert.
- Add `protected get knex()` (or make `source` `protected readonly` + accessor) on `BaseQuerySource` — minimal visibility fix, avoids making `source: any` public.
- Rebuild order: `core` first, then `prov-knex`; add `prebuild` dependency or document `pnpm -r build` topological order (pnpm workspace already orders by dependency).
- Runner fix: pin CI/dev to Node 20 LTS short-term (`.nvmrc` + docs) because `mocha@10 + tsx@4` is broken on Node 26; file follow-up to migrate to `vitest` in a later change.
- `dist/` → `.gitignore`, remove committed `dist/`; fix `prov-knex` exports `import: ./dist/index.js` (currently points at non-existent `.mjs`).
- Keep boolean-marker fix (`false:\uEE10, true:\uEE11`) as-is; cover with `postProcessKnexQuery` round-trip test.

## Risks / Trade-offs

- Node pin may annoy Node-26 users; mitigated by documenting and scheduling vitest migration.
- Removing committed `dist/` is a one-time diff churn; necessary to stop stale-type bugs.
