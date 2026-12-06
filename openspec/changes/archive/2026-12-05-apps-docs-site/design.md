# Design

## Context

`apps/docs-site` is a stub Swelte project (hello-world `+page.v`/`+page.svelte`, empty `src/lib/index.ts`). The shape to copy is `~/dev/swelte/examples/docs-site`: `+route.svelte` layout shell, per-guide `+page.v` (probe `ping` arm) + `+page.svelte`, `src/lib/` shared components (`Code.svelte`, `code.ts`, `DocsNav.svelte`, `search.ts`, `theme.ts`, `snippets.ts`/`snippets.gen.ts`), `scripts/highlight-code.mjs` (shiki, Node-only, `predev`/`prebuild`), Tailwind + daisyUI `app.css`, `src/app.ts` theme boot. See proposal.md for motivation — don't restate it. Content sources are `README.md` files + `openspec/specs/*` scenarios; docs render static snippets and never import `@linq.ts` at SSR time.

## Goals / Non-Goals

**Goals:**

- One Swelte app in the pnpm workspace that documents core/knex/lq/editors with searchable, themed, SSR-rendered guides.
- Zero SSR risk: all highlighting at build time, search as a static index, browser APIs behind `onMount`.
- Keep `swelte check` and `svelte-check` green; keep the app `private: true`.

**Non-Goals:**

- Interactive query playground / live execution in the browser (static snippets only).
- Versioned docs or i18n — single latest tree, English only.
- Changes to any published package API or spec behavior.

## Decisions

- **Mirror the example layout 1:1 (routes, lib, scripts).** Rationale: proven SSR-safe pattern (sync QuickJS render, `experimental.async` client flag in both `svelte.config.js` and `vite.config.ts`); alternatives (custom layout, MDsveX-style runtime markdown) reintroduce SSR/async risk and diverge from the reference the user asked for.
- **Static `snippets.ts` source of truth + shiki `snippets.gen.ts`.** Rationale: exact copy of the example's `highlight-code.mjs` flow (`github-light`/`github-dark`, `defaultColor: false`, strip outer `pre>code`); pages use `<Code snippet={codeHtml.key} />`. Alternative (runtime highlight.js) would need WASM/async in SSR — rejected.
- **Curated guides, not README passthrough.** Rationale: READMEs are reference-dense and spec scenarios are terse; each guide gets hand-written prose + 1–3 snippets distilled from them, so install/quickstart read as tutorials and operator pages as references. Alternative (build-time markdown import of READMEs) keeps README structure that doesn't fit a guide IA.
- **Route map follows package boundaries.** `/core/*`, `/knex/*`, `/lq/*`, `/editors/*` plus `/`, `/install`, `/quickstart`; nav groups Start / Core / Knex·SQL / LQ DSL / Editors. Rationale: matches the repo's mental model (`packages/*` table in root README); alternative flat list would hide which package a page documents.
- **Each `+page.v` keeps a `ping` probe arm only (no data load).** Rationale: Swelte convention from the example — the API dispatcher needs a leaf `.v` to claim the URL; docs content is static so no `load` payload is needed except `/` tagline if desired. Alternative (load-driven markdown) adds server coupling for zero benefit.
- **Styling: Tailwind v4 + daisyUI, same `app.css` token CSS.** Rationale: visual parity with the reference (hero, cards, tables, `swelte-code` dual-theme vars); alternative custom CSS would drift and cost effort.

## Risks / Trade-offs

- [Risk] Snippet examples drift from library behavior → Mitigation: snippets are distilled from READMEs + spec scenarios; tasks require eyeball-diffing each guide against its source README before marking done.
- [Risk] `snippets.gen.ts` goes stale (edited `snippets.ts` without re-running) → Mitigation: wire `highlight` into `predev`/`prebuild` exactly like the example; never commit stale generated output.
- [Risk] SSR breakage from browser API leaks (`window`/`document` in render path) → Mitigation: follow the example's rules — search is a static index filtered in a `$derived` guarded by `typeof window`, theme/search wiring inside `onMount`; verify with `swelte check` + `swelte build`.
- [Risk] Scope creep (playground, versioning) → Mitigation: explicitly non-goals; any such request becomes a follow-up change.

## Migration Plan

No migration — new app content only. Deploy: none required by this change (local `swelte dev` / `swelte build` + `preview`). Rollback: revert `apps/docs-site/*` to the stub; no other packages are touched.

## Open Questions

None — layout, content sources, and route map are all fixed by the reference example and existing READMEs.
