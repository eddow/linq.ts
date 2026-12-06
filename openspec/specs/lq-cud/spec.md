# lq-cud Specification

## Purpose

Extends LQ with deferred operation-first insert, update, and delete syntax that executes through existing target-bound CUD semantics.

## Requirements

### Requirement: Operation-first write grammar

LQ SHALL accept update u in ${target} followed by optional repeated where clauses and terminal select object patch; delete u in ${target} followed by optional repeated where clauses; insert in ${target} select object record; and insert in ${target} from s in ${source} followed by optional where clauses and terminal select object records. Other initial write clause combinations SHALL reject with clause-index diagnostics.

#### Scenario: Computed update
- **WHEN** parsing `update u in ${users} where u.id === ${id} select { age: u.age + 1 }`
- **THEN** it produces a deferred update retaining users as target, the identity predicate, and a partial computed patch.

#### Scenario: Delete and insert
- **WHEN** parsing a filtered delete or an insert with a constant object selection
- **THEN** it constructs the corresponding deferred command and performs no writes during construction.

#### Scenario: Source-driven insert
- **WHEN** an insert reads legacyUsers, filters active rows, and selects new user records
- **THEN** its selected records are supplied once to the target insert when execution starts.

### Requirement: Target-bound CUD dispatch

Write LQ SHALL require a writable engine binding and preserve its executor, owner, and scope. Dispatch SHALL use existing command count/returning behavior and propagate cardinality, permissions, transaction lifetime, and supported version checks. Read-only or unsupported targets SHALL reject before mutation. The DSL SHALL NOT infer a transaction executor from a shared owner alone. (Note: EFL is not yet implemented — see `add-efl-engine`; until it ships, EFL sets reject unsupported direct CUD syntax without bypassing tracking or `saveChanges`.)

#### Scenario: Scoped target
- **WHEN** a write LQ uses a transaction-bound direct target
- **THEN** it executes through that transaction and rolls back with it.

#### Scenario: Returning unavailable
- **WHEN** toArray requests a provider result mode unsupported by the target binding
- **THEN** the command rejects before mutation.

### Requirement: Affected-row result semantics

Count SHALL report affected records. ToArray SHALL report full inserted/updated post-images or deleted pre-images according to the existing CUD contract. Update select SHALL describe changed fields and insert select SHALL describe inserted records. Returned rows SHALL be detached snapshots rather than engine-created tracked entities unless the target's existing returning contract explicitly specifies otherwise.

#### Scenario: Patch selection
- **WHEN** update selects only `{ age: 34 }` and toArray executes
- **THEN** only age is patched and the returning result contains the provider's full affected row snapshots.

### Requirement: Write safety and options

Writes without where SHALL retain existing full-table safety checks. An exported writeOptions(query, options) helper SHALL configure pending write sources using existing cardinality/full-table/version options, rejecting read sources or configuration after execution starts. Predicate-free update/delete SHALL require explicit allowFullTable. A predicate SHALL NOT automatically opt into full-table writes.

#### Scenario: Missing filter
- **WHEN** an update/delete has no where and no full-table opt-in
- **THEN** execution rejects without mutation.

#### Scenario: Expected version forwarding
- **WHEN** a pending write is configured with a supported expected-version option
- **THEN** execution forwards it through the target binding and preserves any conflict response.

### Requirement: Source-driven insert evaluation

Source-driven insertion SHALL validate source readability and target capabilities before evaluating its source. Its read query SHALL evaluate once per write-source execution, and source-reading/projection failure SHALL leave the target untouched. The initial implementation SHALL materialize selected records before invoking the existing insert command and preserve that command's provider guarantees.

#### Scenario: Projection failure
- **WHEN** evaluating an insertion's source projection fails after some source rows
- **THEN** no insert command is dispatched.

### Requirement: LQ CUD documentation

Docs-site SHALL document write syntax, count/toArray/await results, result-mode caching, unsupported methods/subquery use, write options, source-driven insertion materialization, provider capabilities, and transaction examples. It SHALL distinguish write-only await behavior from ordinary read queries.

#### Scenario: Read and write examples
- **WHEN** a reader follows LQ CUD examples
- **THEN** reads use explicit terminals and writes demonstrate deferred construction and single execution without suggesting ordinary queries implement then.
