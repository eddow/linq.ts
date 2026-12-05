# Design

## Context

`WriteCommand<Entry>` currently contains insert, update, delete, and upsert. `CUD.execute` and `executeReturning` delegate to `ACud.doExecute`. `MemCrudProvider` dispatches those commands to array and Set runners, while `MemTransaction` provides staged copies. Query sources are typed, but the command currently has only one entry type. Query sources do not currently expose provider ownership, while writable targets carry both an owner and a handle.

## Goals / Non-Goals

**Goals:** Give query roots and derived views a stable owner without requiring a write handle; preserve the source entry type independently from the target entry type; make merge actions explicit; evaluate memory merges atomically against a stable source result; keep the source query available for future provider compilation.

**Non-Goals:** Implement Knex merge lowering or add a new public table method in this change.

## Decisions

1. Add `mergeFrom` to `WriteCommand<Target, Source = never>` and thread `Source` through `CUD` and `ACud` execution signatures. Existing commands retain their existing call shape. A discriminated union requires either `whenMatched` or `whenNotMatched`; `whenMatched` returns `Partial<Target>` and `whenNotMatched` returns a full `Target`. The match receives `(target: Target, source: Source)` and returns boolean. This preserves typing for distinct target and aggregate source shapes.
2. Add a required opaque `owner: object` to the shared query shape. `WriteTarget` inherits that owner and adds a required handle. Memory query factories, derived `MemQuerySource` and `DirectQuerySource` instances, and Knex query factories and clones propagate a stable identity from their provider. A free memory `from()` uses the shared `MemCrudProvider`. This makes a handle-less aggregate view identifiable without changing it into a writable target.
3. The command carries the `QuerySource<Source>` itself, rather than eagerly calling `toArray` in the CUD layer. `MemCrudProvider` checks the source owner and materializes any enumerable source once, including a source from another provider. A provider with a SQL-only execution path can use the owner to check compatibility and reject an unsupported source before writing. A later Knex executor may inspect and compile a compatible Knex query plan, and must reject an untranslatable source before writing. A plain array of source rows would force client transfer for SQL.
4. Memory execution works from snapshots of target and source rows. It builds all match pairs before applying actions. A source may match zero or one targets, and a target may match zero or one sources. More than one match in either direction throws before mutation. This makes action evaluation deterministic and compatible with set-oriented SQL.
5. Evaluate all action callbacks on clones and compute the final target collection before touching the live array or Set. Preserve target order for updates, append inserts in source order, and return affected snapshots in source order. The count equals the number of updated plus inserted rows. If any read, match, or action fails, the target remains unchanged.
6. A transaction executes the same merge against its staged target collection. Callers use `transaction.query(target)` when the source should include earlier staged writes. A source built from the live target sees committed data. Materialize the source before applying the current merge, including for self-source queries.

## Risks / Trade-offs

- Pairwise matching is O(target rows × source rows) in memory. This initial implementation favors general predicates and deterministic duplicate detection.
- A query owner is provenance, not proof of SQL compilability. The Knex implementation will need a capability check and expression lowering for the two-argument match and action functions.
- Eagerly materializing the source in memory may be expensive for large inputs. It is necessary here to detect duplicate matches and avoid partial writes.
