# lq-expression-grammar Specification

## Purpose

Expression tokens inside `lq` templates color as `linq` (JS-compatible) expressions and feed the language service, instead of collapsing to a single `typescript/Other` blob.

## Requirements

### Requirement: Expression token vocabulary

The system SHALL define the `linq` expression token vocabulary once in `grammar-def.ts`: string/number/boolean/null literals, range-variable identifiers, member access, comparison/arithmetic/logical/nullish/ternary/unary operators, the aggregate + string-method call surface, object-literal punctuation, and `${...}` placeholders.

#### Scenario: Finance filter tokenizes

- **WHEN** a template contains `where g.key != 'Finance'`
- **THEN** `g` is a variable, `.key` a property, `!=` an operator, and `'Finance'` a string — not one `Other` span.

#### Scenario: Group projection tokenizes

- **WHEN** a template contains `select { dept: g.key, n: g.count() }`
- **THEN** braces/colons are punctuation, `dept`/`n` are properties, `g.key` is variable + property, and `count()` is an aggregate call.

### Requirement: Placeholder spans stay opaque and ordered

The system SHALL match `${...}` placeholders as single opaque `variable.other.placeholder.lq` spans BEFORE operators/keywords/member rules run, so `where g.key != ${threshold}` yields variable + property + operator + placeholder, and placeholder contents are never recursively tokenized (a backtick or unbalanced `}` inside a placeholder ends the outer template scan — the pre-existing `findLqTemplates`/`splitPlaceholders` limitation; query placeholders are value/table references in practice).

#### Scenario: Mixed literal and placeholder filter

- **WHEN** a template contains `where g.key != ${threshold} && g.key != 'Finance'`
- **THEN** `${threshold}` is one placeholder token, `&&`/`!=` are operators, `'Finance'` is a string, and no operator match fires inside the placeholder or the string.

### Requirement: Single-source derivation for editors

The system SHALL derive the TextMate grammar, the Monarch definition, the injection `templateBody`, and the semantic-tokens provider from the same vocabulary, so `emit:vscode` output and the dynamic-tag provider never drift apart.

#### Scenario: Vocabulary addition propagates to both paths

- **WHEN** an operator or call name is added to `grammar-def.ts` and artifacts are re-emitted
- **THEN** the checked-in TextMate JSON and the semantic-tokens output both contain it, and `check:grammars` fails while artifacts are stale.

### Requirement: Member-position clause guard

The system SHALL NOT color clause keywords in member position: `u.where` is a property access, only clause-position `where` is a keyword — in both the static TextMate grammar and the semantic-tokens provider (which already guards `prev === '.'`).

#### Scenario: Member named like a keyword

- **WHEN** a fixture contains `where u.where > 0`
- **THEN** only the clause `where` is a keyword; `u.where` is variable + property, and `parser.ts` splits the same clause boundary.
