/**
 * Shared parser for the `lq` comprehension DSL.
 *
 * Single grammar source for:
 *  - the runtime tag (`index.ts`),
 *  - the build plugin (`plugin.ts`, validate-only + compile),
 *  - editor grammars (`grammars.ts`, via `grammar-def.ts`),
 *  - the language server (`packages/lq-ls`).
 *
 * Template model: the tag interleaves `strings` with NUL markers
 * `\0${i}\0` so every `${...}` placeholder keeps its value index.
 * Sources (`in` position) consume a placeholder structurally; value
 * placeholders inside expression fragments lower to bound parameters
 * (never text-interpolated).
 */
import { GRAMMAR_DEF } from './grammar-def'

export interface ParsedClause {
	/** 1-based clause index (first `from` is clause 1). */
	index: number
	kind: string
	/** Raw fragment text with NUL markers intact (not trimmed of markers). */
	text: string
}

export interface ParsedQuery {
	clauses: ParsedClause[]
	/** Highest `${i}` index referenced by any marker. */
	maxPlaceholder: number
}

/** Error carrying the clause index + offending fragment, per diagnostics spec. */
export class LqSyntaxError extends Error {
	constructor(
		public clauseIndex: number,
		public clauseKind: string,
		public fragment: string,
		message: string
	) {
		super(message)
		this.name = 'LqSyntaxError'
	}
}

function fail(index: number, kind: string, fragment: string, message: string): never {
	throw new LqSyntaxError(
		index,
		kind,
		fragment,
		`lq: clause ${index} (${kind}) ${message}: \`${fragment.trim()}\``
	)
}

function isIdentChar(ch: string): boolean {
	return /[A-Za-z0-9_]/.test(ch)
}

/** Mask string/template literals so clause scanning never splits inside them. */
function maskStrings(src: string): string {
	const out = src.split('')
	let i = 0
	let quote: string | null = null
	while (i < src.length) {
		const ch = src[i]
		if (quote === null) {
			if (ch === '"' || ch === "'" || ch === '`') {
				quote = ch
				out[i] = ' '
			}
		} else if (quote === '`' && ch === '$' && src[i + 1] === '{') {
			out[i] = ' '
			out[i + 1] = ' '
			let depth = 1
			i += 2
			while (i < src.length && depth > 0) {
				if (src[i] === '{') depth++
				else if (src[i] === '}') depth--
				out[i] = ' '
				i++
			}
			continue
		} else if (ch === '\\') {
			out[i] = ' '
			if (i + 1 < src.length) out[i + 1] = ' '
			i += 2
			continue
		} else if (ch === quote) {
			quote = null
			out[i] = ' '
		} else {
			out[i] = ' '
		}
		i++
	}
	return out.join('')
}

/** Find top-level `equals` (the join contextual keyword, not `==`/`=>`). */
export function splitTopLevelEquals(text: string): [string, string] | null {
	const masked = maskStrings(text)
	let depthParen = 0
	let depthBracket = 0
	let depthBrace = 0
	for (let i = 0; i < text.length; i++) {
		if (masked[i] === ' ') continue
		const ch = masked[i]
		if (ch === '(') depthParen++
		else if (ch === ')') depthParen--
		else if (ch === '[') depthBracket++
		else if (ch === ']') depthBracket--
		else if (ch === '{') depthBrace++
		else if (ch === '}') depthBrace--
		if (depthParen !== 0 || depthBracket !== 0 || depthBrace !== 0) continue
		if (
			text.startsWith('equals', i) &&
			(i === 0 || !isIdentChar(text[i - 1])) &&
			(i + 6 >= text.length || !isIdentChar(text[i + 6]))
		) {
			return [text.slice(0, i), text.slice(i + 6)]
		}
	}
	return null
}

function matchKeywordAt(_text: string, masked: string, pos: number, kw: string): boolean {
	if (!masked.startsWith(kw, pos)) return false
	if (pos > 0 && (isIdentChar(masked[pos - 1]) || masked[pos - 1] === '.')) return false
	const after = pos + kw.length
	if (after < masked.length && isIdentChar(masked[after])) return false
	if (kw === 'from' || kw === 'join' || kw === 'group' || kw === 'let') {
		const rest = masked.slice(after)
		if (kw === 'let') {
			return /\s+[A-Za-z_]/.test(rest)
		}
		if (kw === 'group') {
			return true
		}
		return /\s+[A-Za-z_]/.test(rest)
	}
	if (kw === 'where' || kw === 'select' || kw === 'orderby') return true
	return true
}

interface Boundary {
	index: number
	kind: string
}

/** Locate clause boundaries at paren/bracket/brace depth 0. */
function findBoundaries(body: string): Boundary[] {
	const masked = maskStrings(body)
	const found: Boundary[] = []
	let depthParen = 0
	let depthBracket = 0
	let depthBrace = 0
	for (let i = 0; i < body.length; i++) {
		const m = masked[i]
		if (m === ' ') continue
		const ch = masked[i]
		if (ch === '(') {
			depthParen++
			continue
		}
		if (ch === ')') {
			depthParen--
			continue
		}
		if (ch === '[') {
			depthBracket++
			continue
		}
		if (ch === ']') {
			depthBracket--
			continue
		}
		if (ch === '{') {
			depthBrace++
			continue
		}
		if (ch === '}') {
			depthBrace--
			continue
		}
		if (depthParen !== 0 || depthBracket !== 0 || depthBrace !== 0) continue
		if (body.charCodeAt(i) === 0) continue
		for (const kw of GRAMMAR_DEF.clauses) {
			if (matchKeywordAt(body, masked, i, kw)) {
				found.push({ index: i, kind: kw })
				break
			}
		}
	}
	return found
}

function placeholderIndexAt(text: string, pos: number): number | null {
	if (text.charCodeAt(pos) !== 0) return null
	const end = text.indexOf('\0', pos + 1)
	if (end === -1) return null
	const n = Number(text.slice(pos + 1, end))
	return Number.isInteger(n) ? n : null
}

/** Split `from <var> in <src>` — src must be exactly one placeholder. */
export function splitFromFragment(fragment: string): { rangeVar: string; source: string } | null {
	const masked = maskStrings(fragment)
	let depthParen = 0
	let depthBracket = 0
	let depthBrace = 0
	for (let i = 0; i < fragment.length; i++) {
		if (masked[i] === ' ') continue
		const ch = masked[i]
		if (ch === '(') depthParen++
		else if (ch === ')') depthParen--
		else if (ch === '[') depthBracket++
		else if (ch === ']') depthBracket--
		else if (ch === '{') depthBrace++
		else if (ch === '}') depthBrace--
		if (depthParen !== 0 || depthBracket !== 0 || depthBrace !== 0) continue
		if (
			fragment.startsWith('in', i) &&
			(i === 0 || !isIdentChar(fragment[i - 1])) &&
			(i + 2 >= fragment.length || !isIdentChar(fragment[i + 2]))
		) {
			const rangeVar = fragment.slice(0, i).trim()
			const source = fragment.slice(i + 2).trim()
			if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(rangeVar)) return null
			return { rangeVar, source }
		}
	}
	return null
}

/** Parse the interleaved template body into 1-based indexed clauses. */
export function parseLqBody(
	body: string,
	_valuesLength: number,
	version: 'v1' | 'v2' = 'v2'
): ParsedQuery {
	const boundaries = findBoundaries(body)
	if (boundaries.length === 0 || boundaries[0].kind !== 'from' || boundaries[0].index !== 0) {
		throw new LqSyntaxError(1, 'from', body, 'a query must start with `from <var> in ${src}`')
	}
	const clauses: ParsedClause[] = []
	for (let b = 0; b < boundaries.length; b++) {
		const start = boundaries[b].index
		const end = b + 1 < boundaries.length ? boundaries[b + 1].index : body.length
		const kind = boundaries[b].kind
		const raw = body.slice(start + kind.length, end)
		clauses.push({ index: b + 1, kind, text: raw })
	}
	let maxPlaceholder = -1
	const markerRe = /\0(\d+)\0/g
	for (let m: RegExpExecArray | null = markerRe.exec(body); m !== null; m = markerRe.exec(body)) {
		maxPlaceholder = Math.max(maxPlaceholder, Number(m[1]))
	}
	// v1 gate: reject v2 keywords with an explicit method-syntax pointer.
	if (version === 'v1') {
		for (const clause of clauses) {
			if (clause.kind === 'join') {
				fail(
					clause.index,
					'join',
					clause.text,
					'needs v2 (`join` is not in v1) — use method syntax `.join()`'
				)
			}
			if (clause.kind === 'group') {
				fail(
					clause.index,
					'group',
					clause.text,
					'needs v2 (`group` is not in v1) — use method syntax `.groupBy()`'
				)
			}
			if (clause.kind === 'let') {
				fail(
					clause.index,
					'let',
					clause.text,
					'needs v2 (`let` is not in v1) — inline the expression in method syntax'
				)
			}
			if (clause.kind === 'from' && clause.index > 1) {
				fail(
					clause.index,
					'from',
					clause.text,
					'needs v2 (second `from` is not in v1) — use method syntax `.selectMany()`'
				)
			}
			if (/\binto\b/.test(maskStrings(clause.text))) {
				fail(
					clause.index,
					clause.kind,
					clause.text,
					'needs v2 (`into` continuations are not in v1) — use method syntax'
				)
			}
		}
	}
	return { clauses, maxPlaceholder }
}

/** Split one `orderby` clause into `(key, descending?)[]` (comma = top level). */
export function splitOrderbyKeys(fragment: string): { key: string; descending: boolean }[] {
	const masked = maskStrings(fragment)
	const parts: string[] = []
	let depthParen = 0
	let depthBracket = 0
	let depthBrace = 0
	let cur = ''
	for (let i = 0; i < fragment.length; i++) {
		if (masked[i] !== ' ') {
			const ch = masked[i]
			if (ch === '(') depthParen++
			else if (ch === ')') depthParen--
			else if (ch === '[') depthBracket++
			else if (ch === ']') depthBracket--
			else if (ch === '{') depthBrace++
			else if (ch === '}') depthBrace--
		}
		if (fragment[i] === ',' && depthParen === 0 && depthBracket === 0 && depthBrace === 0) {
			parts.push(cur)
			cur = ''
		} else {
			cur += fragment[i]
		}
	}
	parts.push(cur)
	return parts.map((p) => {
		const t = p.trim()
		const dm = t.match(/^(.*?)\s+descending\s*$/)
		if (dm) return { key: dm[1].trim(), descending: true }
		const am = t.match(/^(.*?)\s+ascending\s*$/)
		if (am) return { key: am[1].trim(), descending: false }
		return { key: t, descending: false }
	})
}

/** Split `join <var> in <src> on <ok> equals <ik> [into <g>]` at top level. */
export function splitJoinFragment(fragment: string): {
	rangeVar: string
	srcText: string
	outerKey: string
	innerKey: string
	intoVar: string | null
} | null {
	const masked = maskStrings(fragment)
	const scanWord = (word: string): number => {
		let dp = 0
		let db = 0
		let dbr = 0
		for (let i = 0; i < fragment.length; i++) {
			if (masked[i] !== ' ') {
				const ch = masked[i]
				if (ch === '(') dp++
				else if (ch === ')') dp--
				else if (ch === '[') db++
				else if (ch === ']') db--
				else if (ch === '{') dbr++
				else if (ch === '}') dbr--
			}
			if (dp !== 0 || db !== 0 || dbr !== 0) continue
			if (
				fragment.startsWith(word, i) &&
				(i === 0 || !isIdentChar(fragment[i - 1])) &&
				(i + word.length >= fragment.length || !isIdentChar(fragment[i + word.length]))
			) {
				return i
			}
		}
		return -1
	}
	const inAt = scanWord('in')
	if (inAt === -1) return null
	const head = fragment.slice(0, inAt).trim()
	if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(head)) return null
	const rest = fragment.slice(inAt + 2)
	const onAtRel = scanWordOn(rest)
	if (onAtRel === -1) return null
	const srcText = rest.slice(0, onAtRel).trim()
	const afterOn = rest.slice(onAtRel + 2)
	const eq = splitTopLevelEquals(afterOn)
	if (!eq) return null
	let innerKey = eq[1]
	let intoVar: string | null = null
	const intoSplit = splitTopLevelInto(innerKey)
	if (intoSplit) {
		innerKey = intoSplit[0]
		intoVar = intoSplit[1].trim()
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(intoVar)) return null
	}
	const outerKey = eq[0].trim()
	if (!outerKey || !innerKey.trim() || !srcText) return null
	return { rangeVar: head, srcText, outerKey, innerKey: innerKey.trim(), intoVar }
	function scanWordOn(text: string): number {
		const mm = maskStrings(text)
		let dp = 0
		let db = 0
		let dbr = 0
		for (let i = 0; i < text.length; i++) {
			if (mm[i] !== ' ') {
				const ch = mm[i]
				if (ch === '(') dp++
				else if (ch === ')') dp--
				else if (ch === '[') db++
				else if (ch === ']') db--
				else if (ch === '{') dbr++
				else if (ch === '}') dbr--
			}
			if (dp !== 0 || db !== 0 || dbr !== 0) continue
			if (
				text.startsWith('on', i) &&
				(i === 0 || !isIdentChar(text[i - 1])) &&
				(i + 2 >= text.length || !isIdentChar(text[i + 2]))
			) {
				return i
			}
		}
		return -1
	}
}

function splitTopLevelInto(text: string): [string, string] | null {
	const masked = maskStrings(text)
	let dp = 0
	let db = 0
	let dbr = 0
	for (let i = 0; i < text.length; i++) {
		if (masked[i] !== ' ') {
			const ch = masked[i]
			if (ch === '(') dp++
			else if (ch === ')') dp--
			else if (ch === '[') db++
			else if (ch === ']') db--
			else if (ch === '{') dbr++
			else if (ch === '}') dbr--
		}
		if (dp !== 0 || db !== 0 || dbr !== 0) continue
		if (
			text.startsWith('into', i) &&
			(i === 0 || !isIdentChar(text[i - 1])) &&
			(i + 4 >= text.length || !isIdentChar(text[i + 4]))
		) {
			return [text.slice(0, i), text.slice(i + 4)]
		}
	}
	return null
}

/** Split `group <elem> by <key> [into <g>]` at top level. */
export function splitGroupFragment(
	fragment: string
): { element: string; key: string; intoVar: string | null } | null {
	const masked = maskStrings(fragment)
	let dp = 0
	let db = 0
	let dbr = 0
	for (let i = 0; i < fragment.length; i++) {
		if (masked[i] !== ' ') {
			const ch = masked[i]
			if (ch === '(') dp++
			else if (ch === ')') dp--
			else if (ch === '[') db++
			else if (ch === ']') db--
			else if (ch === '{') dbr++
			else if (ch === '}') dbr--
		}
		if (dp !== 0 || db !== 0 || dbr !== 0) continue
		if (
			fragment.startsWith('by', i) &&
			(i === 0 || !isIdentChar(fragment[i - 1])) &&
			(i + 2 >= fragment.length || !isIdentChar(fragment[i + 2]))
		) {
			const element = fragment.slice(0, i).trim()
			let key = fragment.slice(i + 2).trim()
			let intoVar: string | null = null
			const sp = splitTopLevelInto(key)
			if (sp) {
				key = sp[0].trim()
				intoVar = sp[1].trim()
				if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(intoVar)) return null
			}
			if (!element || !key) return null
			return { element, key, intoVar }
		}
	}
	return null
}

/** Split `let <name> = <expr>` (name must be a bare identifier). */
export function splitLetFragment(fragment: string): { name: string; expr: string } | null {
	const m = fragment.trim().match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([\s\S]+)$/)
	if (!m) return null
	return { name: m[1], expr: m[2].trim() }
}

/** Match `from <var> in <groupVar>.DefaultIfEmpty([default])` for left join. */
export function matchDefaultIfEmpty(
	fragment: string
): { rangeVar: string; groupVar: string; defaultText: string | null } | null {
	const m = fragment
		.trim()
		.match(
			/^([A-Za-z_][A-Za-z0-9_]*)\s+in\s+([A-Za-z_][A-Za-z0-9_]*)\.DefaultIfEmpty\(\s*(.*?)\s*\)$/s
		)
	if (!m) return null
	return { rangeVar: m[1], groupVar: m[2], defaultText: m[3] === '' ? null : m[3] }
}

/** True when the `from` source text is exactly one `${i}` placeholder. */
export function sourcePlaceholderIndex(srcText: string): number | null {
	const t = srcText.trim()
	const m = t.match(/^\0(\d+)\0$/)
	return m ? Number(m[1]) : null
}

/** All `${i}` placeholder indexes referenced inside a fragment. */
export function fragmentPlaceholders(fragment: string): number[] {
	const out: number[] = []
	const re = /\0(\d+)\0/g
	for (let m: RegExpExecArray | null = re.exec(fragment); m !== null; m = re.exec(fragment))
		out.push(Number(m[1]))
	return out
}

export function isBareRangeRef(fragment: string, rangeVars: ReadonlySet<string>): boolean {
	return rangeVars.has(fragment.trim())
}

export { placeholderIndexAt }

/** Convert source-level `${...}` placeholders to NUL markers for validation. */
export function markSourcePlaceholders(body: string): { marked: string; count: number } {
	let out = ''
	let count = 0
	let i = 0
	while (i < body.length) {
		if (body[i] === '$' && body[i + 1] === '{') {
			let depth = 1
			i += 2
			while (i < body.length && depth > 0) {
				if (body[i] === '{') depth++
				else if (body[i] === '}') depth--
				i++
			}
			const NUL = String.fromCharCode(0)
			out += `${NUL}${count}${NUL}`
			count++
		} else {
			out += body[i]
			i++
		}
	}
	return { marked: out, count }
}

/**
 * Validate a source-level template body (with `${...}` placeholders) using
 * the SAME parser the runtime tag uses. Returns stub-validated diagnostics.
 * Shape errors come from `parseLqBody`; expression errors need values, so
 * this only guarantees shape/v1-gate parity — see `validateWithStubs` in
 * the plugin for full expression validation via `desugar`.
 */
export function validateSourceBody(body: string, version: 'v1' | 'v2' = 'v2'): void {
	const { marked, count } = markSourcePlaceholders(body)
	parseLqBody(marked, count, version)
}

/**
 * Split source-level `${...}` placeholders out of a template body,
 * preserving each placeholder's verbatim expression text for compile
 * emission. Handles quotes/escapes/brace depth and one level of nested
 * `${...}` inside template literals. (Limitation, shared with
 * `findLqTemplates`: a raw backtick inside a placeholder expression ends
 * the outer template scan early — query placeholders are value/table
 * references in practice.)
 */
export function splitPlaceholders(body: string): { marked: string; exprs: string[] } {
	let marked = ''
	const exprs: string[] = []
	const NUL = String.fromCharCode(0)
	let i = 0
	while (i < body.length) {
		if (body[i] === '$' && body[i + 1] === '{') {
			let j = i + 2
			let depth = 1
			let expr = ''
			let quote: '"' | "'" | '`' | null = null
			let tplInterp = 0
			while (j < body.length && depth > 0) {
				const ch = body[j]
				if (quote === '"' || quote === "'") {
					expr += ch
					if (ch === '\\') {
						expr += body[j + 1] ?? ''
						j += 2
						continue
					}
					if (ch === quote) quote = null
					j++
					continue
				}
				if (quote === '`') {
					if (ch === '\\') {
						expr += ch + (body[j + 1] ?? '')
						j += 2
						continue
					}
					if (ch === '`' && tplInterp === 0) {
						quote = null
						expr += ch
						j++
						continue
					}
					if (ch === '$' && body[j + 1] === '{') {
						tplInterp++
						depth++
						expr += `${ch}{`
						j += 2
						continue
					}
					if (ch === '}' && tplInterp > 0) {
						tplInterp--
						depth--
						expr += ch
						j++
						if (depth === 0) break
						continue
					}
					expr += ch
					j++
					continue
				}
				if (ch === '"' || ch === "'" || ch === '`') {
					quote = ch
					expr += ch
					j++
					continue
				}
				if (ch === '{') depth++
				if (ch === '}') {
					depth--
					if (depth === 0) {
						j++
						break
					}
				}
				expr += ch
				j++
			}
			marked += `${NUL}${exprs.length}${NUL}`
			exprs.push(expr)
			i = j
		} else {
			marked += body[i]
			i++
		}
	}
	return { marked, exprs }
}
