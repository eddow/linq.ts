# Tasks

## 1. Projection normalization and runtime

- [ ] 1.1 Normalize receiver projections before alias and let rewrites. Verify ordinary and joined projections, local-name collisions, unknown receivers, and nested expressions with commas in the runtime test suites.
- [ ] 1.2 Validate output names before constructing selectors in both object forms. Verify copy/copy, copy/explicit and explicit/explicit duplicates and equivalent quoted keys, with diagnostics on the original select.
- [ ] 1.3 Document the syntax with copied, computed and joined fields. Verify the examples on Array and Knex and confirm the provider remains lazy until a terminal executes.

## 2. Build and editor integration

- [ ] 2.1 Route static method emission and template validation through shared normalization. Verify compiled Array and Knex results against the ordinary object equivalents, including a bound placeholder and a joined projection.
- [ ] 2.2 Verify editor diagnostics and token classification against the original template. Update the shared grammar and regenerate artifacts if needed, then run the grammar consistency check and editor analysis fixtures.
