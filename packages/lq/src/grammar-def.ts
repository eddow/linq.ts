/**
 * Single-source grammar definition for the `lq` comprehension DSL.
 * The runtime lexer (`parser.ts`), the build plugin (`plugin.ts`), the
 * editor grammars (`grammars.ts`), and the language server (`lq-ls`)
 * must all derive keyword lists from here so they can never drift apart.
 *
 * Rule: add a keyword here, run the emit script, commit the regenerated
 * artifacts — CI (`check:grammars`) fails while artifacts are stale.
 */

export const LQ_VERSION = '0.1.0'

export interface GrammarDef {
	version: string
	/** Clause-opening keywords in query position. */
	clauses: string[]
	/** Contextual keywords valid only inside specific clauses. */
	contextual: string[]
	/** Order directions inside `orderby`. */
	directions: string[]
	/** Placeholder shape `${...}` (documentation for grammar authors). */
	placeholder: string
}

export const GRAMMAR_DEF: GrammarDef = {
	version: LQ_VERSION,
	clauses: ['from', 'where', 'orderby', 'select', 'join', 'group', 'let'],
	contextual: ['in', 'on', 'equals', 'by', 'into', 'ascending', 'descending'],
	directions: ['ascending', 'descending'],
	placeholder: '${...}',
}

export const CLAUSE_KEYWORDS: readonly string[] = GRAMMAR_DEF.clauses

export function allKeywords(): string[] {
	return [...GRAMMAR_DEF.clauses, ...GRAMMAR_DEF.contextual]
}
