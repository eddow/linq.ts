/**
 * VSCode extension host entry (bundled to `generated/vscode-lq/dist/`).
 *
 * Registers a `DocumentSemanticTokensProvider` for TS/TSX/JS that colours
 * the configured tag (`lq.tagName`, default `"lq"`) by re-scanning with
 * `findLqTemplates(source, tag)`. The static injection grammar covers the
 * default tag; this provider covers custom tags and stays in sync because
 * both derive ranges from the same scanner + `grammar-def.ts` keywords.
 */

import { findLqTemplates } from '@linq.ts/lq/plugin'
import type * as vscodeTypes from 'vscode'

// `vscode` is host-provided at runtime (external in the bundle); the value
// import is only for types here so `tsc --noEmit` (which runs without the
// host module) still checks the provider shape.
declare const vscode: typeof vscodeTypes

const PLACEHOLDER_RE = /\$\{[^}]*\}/g

// Clause list mirrors `packages/lq/src/grammar-def.ts` (single source of
// truth). Kept as a literal here so the packed extension bundle never depends
// on ESM/CJS interop for the grammar-def chunk; `check:grammars` covers the
// emitted TextMate grammars and the parity fixture test covers this path.
const GRAMMAR_CLAUSES = ['from', 'where', 'orderby', 'select', 'join', 'group', 'let']

function clausePattern(): RegExp {
	const alt = GRAMMAR_CLAUSES.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
	return new RegExp(`\\b(${alt})\\b`, 'g')
}

export function computeSemanticTokens(
	source: string,
	tag: string,
	legend: { tokenTypes: string[]; tokenModifiers: string[] }
): { data: number[] } {
	const data: number[] = []
	const keywordIdx = legend.tokenTypes.indexOf('keyword')
	const variableIdx = legend.tokenTypes.indexOf('variable')
	for (const t of findLqTemplates(source, tag)) {
		// Template-local coordinates: the body is the text between the tag's
		// opening backtick (after any `<...>` generics) and the closing one.
		const inner = source.slice(t.start, t.end)
		const openRel = inner.indexOf(String.fromCharCode(96))
		if (openRel === -1) continue
		const bodyStart = t.start + openRel + 1
		const body = source.slice(bodyStart, t.end - 1)
		const push = (absStart: number, absEnd: number, typeIdx: number): void => {
			if (typeIdx < 0 || absEnd <= absStart) return
			const before = source.slice(0, absStart)
			const line = (before.match(/\n/g) ?? []).length
			const lineStart = before.lastIndexOf('\n') + 1
			data.push(line, absStart - lineStart, absEnd - absStart, typeIdx, 0)
		}
		const CLAUSE_RE = clausePattern()
		CLAUSE_RE.lastIndex = 0
		let m: RegExpExecArray | null
		while ((m = CLAUSE_RE.exec(body)) !== null) {
			const s = m.index
			const e = s + m[0].length
			// `u.where` is a member, not a clause: skip keyword after a dot.
			const prev = s > 0 ? body[s - 1] : ''
			if (prev === '.') continue
			push(bodyStart + s, bodyStart + e, keywordIdx)
		}
		PLACEHOLDER_RE.lastIndex = 0
		let pm: RegExpExecArray | null
		while ((pm = PLACEHOLDER_RE.exec(body)) !== null) {
			push(bodyStart + pm.index, bodyStart + pm.index + pm[0].length, variableIdx)
		}
	}
	return { data }
}

export function activate(context: vscodeTypes.ExtensionContext): void {
	const selector: vscodeTypes.DocumentSelector = [
		{ language: 'typescript' },
		{ language: 'typescriptreact' },
		{ language: 'javascript' },
	]
	const legend = new vscode.SemanticTokensLegend(['keyword', 'variable'], [])
	const provider: vscodeTypes.DocumentSemanticTokensProvider = {
		provideDocumentSemanticTokens(
			document: vscodeTypes.TextDocument
		): vscodeTypes.ProviderResult<vscodeTypes.SemanticTokens> {
			const tag = getConfiguredTag((key) => vscode.workspace.getConfiguration().get<string>(key))
			const { data } = computeSemanticTokens(document.getText(), tag, {
				tokenTypes: legend.tokenTypes,
				tokenModifiers: [],
			})
			const builder = new vscode.SemanticTokensBuilder(legend)
			for (let i = 0; i + 4 < data.length + 1; i += 5) {
				builder.push(data[i], data[i + 1], data[i + 2], data[i + 3], data[i + 4])
			}
			return builder.build()
		},
	}
	context.subscriptions.push(
		vscode.languages.registerDocumentSemanticTokensProvider(selector, provider, legend)
	)
}

export function getConfiguredTag(getConfiguration?: (key: string) => string | undefined): string {
	try {
		const tag = getConfiguration?.('lq.tagName')
		if (typeof tag === 'string' && tag.length > 0) return tag
	} catch {
		// Fall through to the default.
	}
	return 'lq'
}
