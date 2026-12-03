# Proposal: deps-refresh

## Why

Toolchain is 19 months stale (Apr 2025 pins) and broken on the current runtime (Node v26.13.1): `mocha@10 + tsx@4.19 + yargs@16` fails to boot (`require is not defined in ES module scope`), `pnpm outdated` itself crashes, `sqlite3@5` needs prebuilds, TS 5.3 lacks current lib support. Stabilization must build on modern versions, not 2025 pins.

## What Changes

- Node: `.nvmrc` 26 (local dev runs v26.13.1), `@types/node ^26`.
- `knex ^3.1.0 → ^3.3.0`, `typescript ^5.3.3 → ^5.9.3` (stay on 5.x: 7.x is native-preview, tsup/mocha ecosystem not ready), `tsup ^8.4.0 → ^9.0.0`, `tsx ^4.19.3 → ^4.23.15`, `mocha ^10.2.0 → ^12.0.3`, `chai ^4.3.10 → ^6.3.0` (ESM-only — check imports), `concurrently ^9.1.2 → ^10.1.0`, `sqlite3 ^5.1.7 → ^6.0.1`, `@types/node ^20 → ^24`, `@types/chai ^4 → ^5`, `acorn ^8.11.0 → ^8.19.0`, `@biomejs/biome ^1.9.4 → ^2.3.x` (check: npm alias `biome@0.3.3` is unrelated — real line is `@biomejs/biome`, latest 2.x).
- Keep `ts-node@10.9.2` (latest, maintenance) or drop if `tsx` covers all usage.
- Refresh `pnpm-lock.yaml`, fix `.npmrc` (`public-hoist-pattern` unknown-config warning), align `pnpm` version pin.
- Verify: `pnpm -r build` + `tsc --noEmit` + full `mocha` suite green on sqlite.

## Capabilities

### New Capabilities
- None — pure toolchain refresh, no spec-level behavior change.

### Modified Capabilities
- None — `skip_specs: true`.

## Impact

- Files: root + both package `package.json`, `pnpm-lock.yaml`, `.nvmrc`, `.npmrc`, `.mocharc.json` if loader flags change.
- Risk: `chai@6` ESM-only and `mocha@12` may need import/config tweaks; `sqlite3@6` native build; `tsup@9` config unchanged (verify).
- Unblocks `revive-stabilize` (which then fixes source against the new toolchain).
