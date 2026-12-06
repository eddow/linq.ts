# Spec Delta

## ADDED Requirements

### Requirement: CUD scope and field feedback

Editor tooling SHALL recognize CUD range variables and insert-source variables, infer available entry members from target/source expressions, and validate selected patch/insert fields where type information is available. Syntax diagnostics SHALL match shared runtime clause-index messages. Tooling SHALL retain one common tag return signature and SHALL NOT claim conditional TypeScript return inference from template text.

#### Scenario: Computed patch completion
- **WHEN** editing `update u in ${users} select { age: u. }` with typed users
- **THEN** completion offers user members and invalid selected fields are diagnosed when their target type is known.

#### Scenario: Invalid write structure
- **WHEN** a delete includes a select clause or an update lacks its terminal object selection
- **THEN** editor and runtime validation report the same structural diagnostic at the offending clause.

#### Scenario: Dynamic operation source
- **WHEN** a source expression's read/write kind cannot be statically established
- **THEN** tooling preserves the common API and runtime source validation remains authoritative.
