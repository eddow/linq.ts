# lq-v2-multi-source Specification

## Purpose

Second-`from` and `let` clauses express correlated sources and computed locals
with C# semantics, lowered to `selectMany` and inline expansion.

## ADDED Requirements

### Requirement: Second-from selectMany and let expansion

The system SHALL support a second `from v in <expr>` restricted to
`outerVar.member` (lowered to `selectMany`) and `let t = <expr>` via textual
inline expansion in later fragments (C#-defined semantics, no tuple-carry
`select` that would change the Knex SQL shape).

#### Scenario: Orders of each customer
- **WHEN** running `` lq`from c in ${customers} from o in c.orders select o.total` ``
- **THEN** rows equal `from(customers).selectMany(c => c.orders)` projected to `total`.
