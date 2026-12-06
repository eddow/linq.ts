# Design

## Context

Runtime select handling in `packages/lq/src/desugar.ts` routes join and group projections through specialized selectors and simple projections through ordinary object parsing. The build plugin validates through desugaring and separately emits method calls. Both paths need the same projection normalization. Core `parseObject` builds an object keyed by output names, so a duplicate can be lost before diagnosis.

## Goals / Non-Goals

**Goals:** Reuse the ordinary object projection syntax, validation, and provider translation. Keep source diagnostics useful in runtime, compiled and editor analysis.

**Non-Goals:** A general JavaScript expression operator, arbitrary receiver expressions, or new provider operations.

## Decisions

1. Recognize the shorthand at the LQ select projection boundary while user-visible aliases are still in scope. Use structural token boundaries for the receiver and balanced braces, then parse the body with the ordinary object rules. Regex-based splitting could misread nested expressions, quoted text and placeholders.
2. Expand only top-level bare entries. Preserve explicit entries, key order and placeholder positions. Validate the receiver even when every field is explicit. Lower before existing let and range-variable rewrites so the result reaches the same join, group and ordinary select paths as an expanded object. Keep source spans associated with the original keys and receiver.
3. Validate output names from the parsed projection entries before constructing or evaluating a selector. Use the same check for both forms, including equivalent quoted names where accepted. Keep the validation at the LQ boundary so method-syntax providers can continue to use their existing object parser.
4. Share normalization across runtime, compiler analysis and static emission. Verify editor analysis recognizes the projection and attributes errors to the original select. Extend shared token handling if the existing grammar fails to classify the receiver or braces.

## Risks / Trade-offs

- Runtime and compiled paths could diverge if only one receives normalized fragments. Test both against the same expanded forms, including a joined projection and a bound placeholder.
- Existing duplicate-key templates that happened to overwrite an earlier field will get a diagnostic. Report the duplicate output field and migrate by removing the earlier field or giving it a distinct name.
