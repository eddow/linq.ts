# lq-v1-diagnostics Specification

## Purpose

Every `lq` template failure reports its clause position and offending fragment so
typos and v1-scope mistakes are diagnosable without reading generated code.

## ADDED Requirements

### Requirement: Clause-index error reporting

The system SHALL reject `join`/`group…by`/`let`/second-`from`/`into` in v1 with an
explicit "needs v2, use method syntax" error, reject unknown range variables and
free closure identifiers, and report every failure with its clause index plus the
offending fragment text.

#### Scenario: v2 keyword in v1
- **WHEN** running `` lq`from u in ${users} join d in ${depts} on u.deptId equals d.id select u` `` on v1
- **THEN** it throws naming the `join` clause and pointing at `.join()` method syntax.

#### Scenario: Unknown range variable
- **WHEN** running `` lq`from u in ${users} where x > 0 select u` ``
- **THEN** it throws naming clause 2 and the unknown identifier `x`.
