# Design: CUD Array provider

## Context

`cud.ts` already centralizes ownership (`ACud.check`), the `{}` guard (`assertSelectionAllowed`), and table sugar (`ATableSource`). `array.ts` has no table concept: `ArrayQuerySource.from(arr)` wraps any array with no `db`/`handle`. Constraints: live-ref semantics (query pipelines read the current array contents — CUD must mutate in place so existing queries observe writes), `Entry extends object` (Example keys are real columns), sync in-memory ops exposed as `Promise` to satisfy `CUD`.

## Goals / Non-Goals

**Goals:**
- One `ArrayDatabase` + `ArrayTableSource` + `ArrayEditSession` trio implementing all of `cud.ts` with zero per-verb ownership boilerplate.
- Shared `matchesExample` + central `forceUnique` so Knex can reuse the *semantics* without drift.
- Staged-copy transactions with zero copy when no session is open.

**Non-Goals:**
- Persistence, schema migration, auto-increment PKs (store owns row shape; insert stores what it is given).
- `ON CONFLICT`-style true upsert (Array has no constraints to conflict on — update-or-insert is exact).

## Decisions

1. **Store = `Record<string, Entry[]>` keyed by table name; `from(name)` creates the array on first use.** Alternative (caller passes the array) rejected: `Database.from(root: never)` fix will take a name/key, and the DB must own the ref for sessions to swap on commit.
2. **`matchesExample(row, ex)` in `cud.ts`, next to `isExample`:** `undefined` ⇒ skip key; `null` ⇒ `row[k] === null`; else `stableKey(row[k]) === stableKey(ex[k])` (consistent with `contains`/`distinct` value equality). `toPredicate(sel)` companion converts either Selection to a closure — Array uses it directly; Knex uses the semantics for its `where` lowering.
3. **`forceUnique` enforced centrally in `ACud`** (wrap `doX` result: count from `number | Entry[]` ⇒ `Array.isArray ? length : n`; throw on 0/>1 before returning; Array `doX` stays side-effect-complete-or-throw by computing matches first, mutating second). Rationale: review finding — documented-but-unenforced opt is a contract lie; per-provider enforcement would drift.
4. **Upsert-miss merge order: `{...definedExampleFields, ...dataObject}`** (data wins). Function `data(undefined)` result is used as-is when the selection is a Predicate (no Example to seed from); when the selection is an Example it is likewise merged *over* the Example so `upsert({id:9},{name:'n'})` ⇒ `{id:9,name:'n'}`.
5. **Session = deep clone per table on first write (copy-on-first-touch) + `commit` swaps refs.** Reads via session tables see staged arrays. `structuredClone` (Node 20+) over JSON round-trip (preserves `undefined` correctly — JSON drops it).

## Risks / Trade-offs

- `stableKey` deep-equality on every Example key is O(row × keys) — fine for in-memory v1; Knex pushes it to SQL anyway.
- Function Updaters run once per row in table order; throwing mid-update must not partially apply ⇒ compute all patches first, assign second.
- `db` on `ATableSource` is typed `Database` but `ACud` sugar casts — Array session tables bind `db` to the *session's parent Database* per `AEditSession.check` (`t.db !== this.db`); ensure session-created tables point at the parent, not the session.
