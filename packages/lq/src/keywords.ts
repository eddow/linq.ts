/** Shared keyword tables for the `lq` comprehension DSL.
 * Single source of truth lives in `grammar-def.ts` (re-exported here for
 * granular imports); editors and the runtime must never hard-code keywords.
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

export const V2_ONLY_CLAUSES: ReadonlySet<string> = new Set(['join', 'group', 'let'])
