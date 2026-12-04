/**
 * Pure grammar builders generated from the single `grammar-def.ts`.
 *
 * The runtime lexer (`parser.ts`), the build plugin (`plugin.ts`), and the
 * editors must never drift apart: every keyword list here derives from
 * `GRAMMAR_DEF`, and `apps/editors/scripts/emit-vscode.ts` writes the
 * checked-in editor VSCode artifact (`apps/editors/generated/vscode-lq/`).
 * CI (`check:grammars` in apps/editors) fails on stale artifacts.
 */
import { GRAMMAR_DEF } from './grammar-def'

export { LQ_VERSION } from './grammar-def'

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

export function getTextMateGrammar(): TextMateGrammar {
	const kw = GRAMMAR_DEF.clauses.join('|')
	const ctx = GRAMMAR_DEF.contextual.join('|')
	return {
		name: 'lq',
		scopeName: 'source.lq',
		patterns: [{ include: '#placeholder' }, { include: '#clause' }, { include: '#contextual' }],
		repository: {
			placeholder: { match: '\\$\\{[^}]*\\}', name: 'variable.other.placeholder.lq' },
			clause: { match: `\\b(${kw})\\b`, name: 'keyword.clause.lq' },
			contextual: { match: `\\b(${ctx})\\b`, name: 'keyword.contextual.lq' },
		},
	}
}

export function getMonarchDef(): MonarchDef {
	return {
		keywords: [...GRAMMAR_DEF.clauses],
		tokenizer: {
			root: [
				[/\\$\\{[^}]*\\}/, 'placeholder'],
				[new RegExp(`\\b(${GRAMMAR_DEF.clauses.join('|')})\\b`), 'keyword.clause'],
				[new RegExp(`\\b(${GRAMMAR_DEF.contextual.join('|')})\\b`), 'keyword.contextual'],
			],
		},
	}
}

/** Tree-sitter rules source (single-source: keywords injected from the def). */
export function getTreeSitterRules(): string {
	const clauses = GRAMMAR_DEF.clauses.map((k) => `"${k}"`).join(' ')
	const contextual = GRAMMAR_DEF.contextual.map((k) => `"${k}"`).join(' ')
	return `; lq tree-sitter rules (generated from grammar-def.ts v${GRAMMAR_DEF.version})
(clauses: ${clauses})
(contextual: ${contextual})
`
}
