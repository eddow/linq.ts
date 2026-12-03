# Design: deps-refresh

## Context

Running Node v26.13.1, pnpm 10.7.1. `pnpm outdated -r` crashes (`optionalDependencies` read). Latest majors (Dec 2026): knex 3.3.0, tsup 9.0.0, tsx 4.23.15, mocha 12.0.3, chai 6.3.0, concurrently 10.1.0, sqlite3 6.0.1, @types/node 26.6.11, acorn 8.19.0. TS latest is 7.0.2 but ecosystem (tsup/mocha/ts-node) targets 5.x — stay on TS 5.9.x.

## Goals / Non-Goals

**Goals:** `pnpm install` clean, `build` + `tsc` + `mocha` green on Node 24/26, lockfile current.
**Non-Goals:** No source fixes (that's `revive-stabilize`); no vitest migration; no publish.

## Decisions

- TypeScript `^5.9.3` (latest 5.x), not 7.x — tsup 9 + ts-node support 5.x; revisit TS 7 when ecosystem catches up.
- `@types/node ^26` (match local Node 26).
- `chai ^6` is ESM-only: `import { expect } from 'chai'` still works in ESM mocha+tsx; if CJS friction, fall back to `chai@5`.
- `sqlite3 ^6.0.1` keeps `onlyBuiltDependencies: [sqlite3]` + `public-hoist-pattern=*sqlite3*` (fix the npm-unknown warning by scoping that key to pnpm only — move out of `.npmrc` if npm reads it; actually `.npmrc` `public-hoist-pattern` is a pnpm key that npm warns on — keep, warning is harmless, or set `NPM_CONFIG` ignore).
- `mocha@12`: check `.mocharc.json` `loader/node-option` flags still valid; `tsx` covers TS loading so `ts-node` may become redundant — keep for now, remove if unused.
- `@biomejs/biome`: bump to `^2.3.3` (verify `npm view @biomejs/biome version` at apply time; the `biome@0.3.3` hit above was the wrong package name).
- pnpm: keep `10.7.1` pin unless `corepack`/latest needed; refresh lock with `pnpm install --lockfile-only` then full install.

## Risks / Trade-offs

- `sqlite3@6` native rebuild may need build tools on CI — mitigate with prebuilds (usual) and document.
- `mocha@12` may drop old flags — mitigate by running suite immediately and adjusting `.mocharc.json`.
