/**
 * Pure grammar builders generated from the single `grammar-def.ts`.
 *
 * The runtime lexer (`parser.ts`), the build plugin (`plugin.ts`), and the
 * editors must never drift apart: every keyword list here derives from
 * `GRAMMAR_DEF`, and `apps/editors/scripts/emit-vscode.ts` writes the
 * checked-in editor VSCode artifact (`apps/editors/generated/vscode-lq/`).
 * CI (`check:grammars` in apps/editors) fails on stale artifacts.
 */
import {
	callAlternation,
	constantAlternation,
	GRAMMAR_DEF,
	guardedKeywordAlternation,
	operatorAlternation,
} from './grammar-def'

export {
	GRAMMAR_DEF,
	MEMBER_GUARD,
	callAlternation,
	constantAlternation,
	EXPRESSION_DEF,
	guardedKeywordAlternation,
	LQ_VERSION,
	operatorAlternation,
} from './grammar-def'

export interface TextMateGrammar {
	name: string
	scopeName: string
	patterns: unknown[]
	repository: Record<string, unknown>
}

export interface MonarchDef {
	tokenizer: Record<string, unknown[]>
	keywords: string[]
}

/**
 * Shared tokenizer: one ordered rule list feeding the TextMate repository,
 * the Monarch tokenizer, and the injection `templateBody`. Order is the
 * contract -- placeholders and strings first so no `!=` match fires inside
 * `${...}` or `'...'`; calls before bare keywords; member-guarded keywords;
 * member access next; operators and punctuation last.
 *
 * Every pattern carries its scope name so static JSON and the dynamic
 * semantic-tokens provider can never drift apart.
 */
export interface GrammarRule {
	/** Repository key / tokenizer name. */
	name: string
	match: string
	scope: string
}

/** Single source for the placeholder shape (opaque, never nested). */
export const PLACEHOLDER_MATCH = '\\$\\{[^}]*\\}'

/**
 * Ordered expression rules derived from `GRAMMAR_DEF`. Ordering of the
 * returned array IS the tokenizer ordering:
 *
 *  1. `string` (with escapes -- mirrors `maskStrings` in parser/desugar),
 *  2. `placeholder` (opaque `${...}`, never recursively tokenized),
 *  3. `call` (`entries.count()`, `u.name.startsWith(`, `Math.floor(`),
 *  4. `clause` / `contextual` keywords (member-guarded: `u.where` excluded),
 *  5. `member` (`.key` property access),
 *  6. `constant` (`true/false/null/...`),
 *  7. `number` literals,
 *  8. `operator` (longest-first: `!=` before `!`),
 *  9. `punctuation` (`{}(),:` + brackets).
 */
export function expressionRules(): GrammarRule[] {
	const kw = guardedKeywordAlternation(GRAMMAR_DEF.clauses)
	const ctx = guardedKeywordAlternation(GRAMMAR_DEF.contextual)
	return [
		{ name: 'string', match: GRAMMAR_DEF.expressions.strings, scope: 'string.quoted.lq' },
		{ name: 'placeholder', match: PLACEHOLDER_MATCH, scope: 'variable.other.placeholder.lq' },
		{
			name: 'call',
			match: '\\.(' + callAlternation() + ')\\b(?=\\s*\\()',
			scope: 'entity.name.function.lq',
		},
		{ name: 'clause', match: kw, scope: 'keyword.clause.lq' },
		{ name: 'contextual', match: ctx, scope: 'keyword.contextual.lq' },
		{
			name: 'member',
			match: '\\.([A-Za-z_][A-Za-z0-9_]*)',
			scope: 'variable.other.property.lq',
		},
		{ name: 'constant', match: constantAlternation(), scope: 'constant.language.lq' },
		{ name: 'number', match: GRAMMAR_DEF.expressions.number, scope: 'constant.numeric.lq' },
		{ name: 'operator', match: operatorAlternation(), scope: 'keyword.operator.lq' },
		{
			name: 'punctuation',
			match: '[' + GRAMMAR_DEF.expressions.punctuation + ']',
			scope: 'punctuation.definition.lq',
		},
	]
}

export function getTextMateGrammar(): TextMateGrammar {
	const rules = expressionRules()
	const byName = (name: string): GrammarRule => {
		const rule = rules.find((r) => r.name === name)
		if (!rule) throw new Error('missing grammar rule: ' + name)
		return rule
	}
	const repository: Record<string, unknown> = {}
	for (const r of rules) {
		repository[r.name] = { match: r.match, name: r.scope }
	}
	return {
		name: 'lq',
		scopeName: 'source.lq',
		patterns: rules.map((r) => ({ include: '#' + r.name })),
		repository,
	}
}

export function getMonarchDef(): MonarchDef {
	const rules = expressionRules()
	return {
		keywords: [...GRAMMAR_DEF.clauses],
		tokenizer: {
			root: rules.map((r) => [new RegExp(r.match), r.scope]),
		},
	}
}

/** Tree-sitter rules source (single-source: keywords injected from the def). */
export function getTreeSitterRules(): string {
	const clauses = GRAMMAR_DEF.clauses.map((k) => '"' + k + '"').join(' ')
	const contextual = GRAMMAR_DEF.contextual.map((k) => '"' + k + '"').join(' ')
	return '; lq tree-sitter rules (generated from grammar-def.ts v' + GRAMMAR_DEF.version + ')\n(clauses: ' + clauses + ')\n(contextual: ' + contextual + ')\n'
}
