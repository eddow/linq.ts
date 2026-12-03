# Tasks: deps-refresh

## 1. Version bumps

- [x] 1.1 Bump root + core + prov-knex `package.json` deps (knex 3.3, TS 5.9, tsup 9, tsx 4.23, mocha 12, chai 6, concurrently 10, sqlite3 6, @types/node 24, acorn 8.19, biome 2.x) and verify `pnpm install` completes clean
- [x] 1.2 Refresh `pnpm-lock.yaml`, fix `.npmrc` unknown-config warning, add `.nvmrc` (Node 24) and verify fresh `pnpm install --frozen-lockfile` passes

## 2. Verification on new toolchain

- [x] 2.1 Verify `pnpm -r build` (tsup) succeeds on all packages with new versions
- [x] 2.2 Verify `mocha` suite boots and runs on Node 26 (adjust `.mocharc.json` loader flags if needed) and record green/red baseline for `revive-stabilize`
