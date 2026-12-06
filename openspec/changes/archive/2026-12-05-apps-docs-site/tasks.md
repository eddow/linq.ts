# Tasks

## 1. Shell + shared lib

- [x] 1.1 Port layout shell (`+route.svelte`, `app.css`, `app.ts`, `index.html` title) from the example docs-site with linq.ts nav groups and verify `swelte dev` renders the shell with sidebar + theme toggle.
- [x] 1.2 Port shared lib (`Code.svelte`, `code.ts`, `DocsNav.svelte`, `search.ts` with linq.ts index, `theme.ts`) and verify `swelte check` passes with no SSR-unsafe imports.
- [x] 1.3 Add `snippets.ts` seed + `scripts/highlight-code.mjs` wired into `predev`/`prebuild` (tailwind/daisyUI/shiki deps) and verify `npm run highlight` regenerates `snippets.gen.ts`.

## 2. Start routes

- [x] 2.1 Build `/`, `/install`, `/quickstart` routes (`+page.v` ping arm + `+page.svelte`) from root README quickstart and verify each renders its heading plus a highlighted snippet.
- [x] 2.2 Document install/quickstart commands against the READMEs and verify copy-pasted `pnpm install && pnpm build` flow reads correctly.

## 3. Core + Knex guides

- [x] 3.1 Build `/core/*` guides (filtering, projection, ordering/paging, joins, set ops, aggregations, CUD) with snippets from `packages/core/README.md` + query/cud specs and verify each snippet matches its source behavior.
- [x] 3.2 Build `/knex/*` guides (provider, SQL lowering, streaming, diagnostics) with snippets from `packages/knex/README.md` + provider specs and verify `toSQL()`/streaming examples match the README.

## 4. LQ + Editors guides

- [x] 4.1 Build `/lq/*` guides (v1 syntax, v2 join/group, expression language, plugin, grammars) with snippets from `packages/lq/README.md` + lq specs and verify clause coverage (from/where/orderby/select/join/group).
- [x] 4.2 Build `/editors/*` guides (VSCode extension, TS Server plugin) from `apps/editors/README.md` and verify setup steps run as written.

## 5. Integration

- [x] 5.1 Wire search index + prev/next links across all routes and verify every guide is reachable via nav and search with no dead links.
- [x] 5.2 Run `swelte check`, `svelte-check`, and `swelte build` and verify all three pass; fix SSR or type errors before marking done.
