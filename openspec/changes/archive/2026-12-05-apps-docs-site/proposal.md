# Proposal

## Why

`@linq.ts` ships four documented surfaces (core, knex, lq, editors) as README + openspec specs, but there is no browseable documentation site. Contributors and users must read raw markdown across packages. A Swelte `apps/docs-site` gives one searchable, themed, SSR-rendered home for the whole API, modeled on the proven `~/dev/swelte/examples/docs-site` layout.

## What Changes

- Flesh out existing stub `apps/docs-site` (currently hello-world `+page.v`/`+page.svelte`) into a full Swelte docs site inspired by `~/dev/swelte/examples/docs-site`:
  - Layout shell (`+route.svelte`): navbar, sidebar nav groups, search box (`/` shortcut), light/dark theme toggle, mobile drawer.
  - Routes: `/` overview, `/install`, `/quickstart`, plus per-package guides: `/core/*` (filtering, projection, ordering/paging, joins, set ops, aggregations, CUD), `/knex/*` (provider, SQL lowering, streaming, diagnostics), `/lq/*` (syntax v1/v2, expression language, plugin, grammars), `/editors/*` (VSCode + TS Server).
  - Shared lib: `Code.svelte` + `code.ts` (themed snippet type), `DocsNav.svelte` (next/related), `search.ts` (static index), `theme.ts`, `snippets.ts` + `snippets.gen.ts` (build-time shiki highlighting via `scripts/highlight-code.mjs` wired into `predev`/`prebuild`).
  - Styling: Tailwind + daisyUI (`app.css`), dual-theme shiki tokens keyed on `data-theme`.
  - SSR-safe by construction: static snippet HTML, plain client search index, `onMount`-gated browser APIs; each guide `+page.v` exposes a `ping` probe arm per Swelte convention.
- Content source: package READMEs (`packages/*/README.md`, `apps/editors/README.md`) plus curated examples from `openspec/specs/*` and root `README.md`; no runtime dependency on `linq.ts` packages (docs render static snippets, never execute queries in SSR).
- Keep `private: true`, pnpm workspace membership, `swelte check` / `svelte-check` green.

## Capabilities

### New Capabilities

- `docs-site`: browseable documentation site for `@linq.ts` — layout/navigation/search/theming, guide routes per package, and build-time code highlighting.

### Modified Capabilities

- None — no library runtime behavior changes.

## Impact

- Only `apps/docs-site/*` changes (routes, lib, scripts, styles, package.json deps: tailwind/daisyUI/shiki). No changes to `packages/*`, `openspec/specs/*`, or published exports.
- New dev dependency weight (tailwind, daisyUI, shiki) scoped to `apps/docs-site`, matching the example docs-site.
- Build: `swelte build` / `swelte dev` must keep working; `npm run highlight` regenerates `snippets.gen.ts` before dev/build.
