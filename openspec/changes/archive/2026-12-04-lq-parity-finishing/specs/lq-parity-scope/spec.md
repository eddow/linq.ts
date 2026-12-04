# lq-parity-scope Specification

## Purpose

Range-variable scoping follows C# exactly where implemented, and every remaining
deviation is an explicit, tested non-goal instead of a silent mis-compile.

## ADDED Requirements

### Requirement: Terminal-group rejection and multi-from transparency

The system SHALL reject a terminal `group … by …` with no `select`/`into` (illegal
in C#), SHALL keep all range variables alive across multi-`from` (full
`__pair.__outer` rewrite) or explicitly spec single-var shadowing, and SHALL
evaluate `where` between `join … into g` and `select` on the outer scope.

#### Scenario: Terminal group rejected
- **WHEN** running `` lq`from u in ${users} group u by u.dept` ``
- **THEN** it throws naming the missing terminal `select`.

#### Scenario: Both range variables visible after second from
- **WHEN** running `` lq`from c in ${customers} from o in c.orders select { c: c.name, t: o.total }` ``
- **THEN** rows carry both outer and inner fields, or the template throws an
  explicit single-var-shadowing error (one behavior, tested).

### Requirement: Explicit non-goals

The system SHALL document as explicit non-goals (with method-syntax pointers) any
of: subqueries inside expressions, chained joins over two prior variables, `let`
in join/group keys, `orderby` after `group`/`join`, `select`-before-`group`.
Each non-goal SHALL have a test pinning its explicit error.

#### Scenario: Subquery rejected with pointer
- **WHEN** running a `where` fragment containing a nested `from … select`
- **THEN** it throws an explicit unsupported-subquery error pointing at method syntax.
