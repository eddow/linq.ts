# Spec Delta

## Purpose

Provide a single browseable documentation site for all `@linq.ts` surfaces so users can learn, search, and copy working examples without reading raw repo markdown. Covers site shell, guide content, and doc build pipeline.

## ADDED Requirements

### Requirement: Docs site shell with navigation, search, and theming

The system SHALL provide a Swelte layout shell with grouped sidebar navigation, client-side search, and a light/dark theme toggle that renders server-side without browser APIs.

#### Scenario: Sidebar navigation reaches every guide

- **WHEN** a user opens the docs site and expands the nav groups (Start, Core, Knex/SQL, LQ DSL, Editors)
- **THEN** each guide route (overview, install, quickstart, every core/knex/lq/editors page) is linked and navigating to it renders its heading and content.

#### Scenario: Search finds guides without network

- **WHEN** a user types a keyword (e.g. `join`, `streaming`, `where`) into the search box
- **THEN** the site filters a static in-bundle index locally and shows matching guides with links, with no fetch or SSR dependency.

#### Scenario: Theme toggle persists across pages

- **WHEN** a user toggles light/dark and navigates to another guide
- **THEN** the chosen theme applies before first paint (no flash) via the persisted preference and `data-theme`, and code blocks re-theme without re-highlighting.

### Requirement: Package guide coverage for core, knex, lq, and editors

The system SHALL publish one guide route per major `@linq.ts` surface, with accurate descriptions and copyable code examples derived from the package READMEs and specs.

#### Scenario: Core query guides render working examples

- **WHEN** a user opens a core guide (filtering, projection, ordering/paging, joins, set operations, aggregations, CUD)
- **THEN** the page shows a description matching `packages/core/README.md` behavior plus at least one TypeScript snippet that typechecks against `@linq.ts/core` semantics.

#### Scenario: Knex provider guides show SQL semantics

- **WHEN** a user opens a knex guide (provider setup, SQL lowering, streaming, diagnostics/budgets)
- **THEN** the page shows provider setup, `toSQL()`/`toQueryPlan()` inspection, and streaming (`for await`) examples consistent with `packages/knex/README.md`.

#### Scenario: LQ and editor guides show DSL and tooling

- **WHEN** a user opens an lq or editors guide (v1 syntax, v2 join/group, expression language, build plugin, grammars, VSCode extension)
- **THEN** the page shows the clause syntax, desugar relationship to fluent calls, and editor setup steps consistent with `packages/lq/README.md` and `apps/editors/README.md`.

### Requirement: Build-time code highlighting with SSR-safe rendering

The system SHALL highlight all code snippets at build time and render them as static HTML so the QuickJS SSR renderer never executes highlighting, WASM, or async work.

#### Scenario: Snippets regenerate before dev and build

- **WHEN** a contributor runs the docs-site dev or build command
- **THEN** the highlight script regenerates `snippets.gen.ts` from `snippets.ts` and pages render the new HTML without manual steps.

#### Scenario: SSR renders code blocks without client APIs

- **WHEN** the Swelte SSR bundle renders any guide page
- **THEN** code blocks appear as pre-highlighted static markup with dual light/dark token variables and no `window`/`document`/`fetch` access during render.
