# lq-diagnostics Specification

## Purpose

Every `lq` template failure reports its clause position and offending fragment so
typos and scope mistakes are diagnosable without reading generated code.

## Requirements

### Requirement: Clause-index error reporting

The system SHALL reject unknown range variables and
free closure identifiers, and report every failure with its clause index plus the
offending fragment text.

#### Scenario: Unknown clause keyword
- **WHEN** running `` lq`from u in ${users} join d in ${depts} on u.deptId equals d.id select u` `` with an unsupported shape
- **THEN** it throws naming the `join` clause and pointing at `.join()` method syntax.

#### Scenario: Unknown range variable
- **WHEN** running `` lq`from u in ${users} where x > 0 select u` ``
- **THEN** it throws naming clause 2 and the unknown identifier `x`.
