/** Shared keyword tables for the `lq` comprehension DSL.
 * Single source of truth lives in `grammar-def.ts` (re-exported here for
 * granular imports); editors and the runtime must never hard-code keywords.
 *
 * NOTE: `CLAUSE_KEYWORDS` enumerates the READ clause subset (kept for
 * historical granular imports). The full clause vocabulary — including the
 * write heads `update`/`delete`/`insert` — lives in `GRAMMAR_DEF.clauses`.
 * New code should import from `grammar-def.ts` (or `./grammars`) instead.
 */
export const CLAUSE_KEYWORDS = [
	'from',
	'where',
	'orderby',
	'select',
	'join',
	'group',
	'let',
] as const

export type ClauseKeyword = (typeof CLAUSE_KEYWORDS)[number]

export const JOIN_SUB_KEYWORDS = ['on', 'equals', 'into'] as const
export const GROUP_SUB_KEYWORDS = ['by', 'into'] as const
export const ORDER_DIRECTIONS = ['ascending', 'descending'] as const
/** Continuation keyword allowed after `select`/`group`/`join` result clauses. */
export const INTO_KEYWORD = 'into' as const
/** `from x in g.DefaultIfEmpty()` — the left-join marker call. */
export const DEFAULT_IF_EMPTY = 'DefaultIfEmpty' as const
