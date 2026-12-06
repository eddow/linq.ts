/**
 * Node-only build plugin for `lq` templates (`@linq.ts/lq/plugin`).
 *
 * Two modes over the SAME parser (`parser.ts`) as the runtime tag:
 *  - `validate-only` (default): scan for `` lq`...` `` templates, parse each,
 *    and fail the build with the same clause-index diagnostics the runtime
 *    tag throws;
 *  - `compile` (opt-in): emit the equivalent `from(...).where(...).select(...)`
 *    call sequence with sourcemaps; templates that are not statically
 *    analyzable fall back to the runtime tag unchanged (never diverge).
 *
 * Never imported by the runtime entry (`index.ts`) — enforced by the
 * import-boundary test.
 */
import { analyzeStructure, desugar, emitMethodCalls, type LqAnalysis } from './desugar'
import { markSourcePlaceholders, parseLqBody, splitPlaceholders } from './parser'

export type { ParsedClause, ParsedQuery } from './parser'
export {
	expandReceiverBody,
	markSourcePlaceholders,
	matchReceiverProjection,
	parseLqBody,
	sourcePlaceholderIndex,
} from './parser'

export interface LqPluginOptions {
	mode?: 'validate-only' | 'compile'
	tag?: string
}

export interface LqCompiledTemplate {
	start: number
	end: number
	code: string
	map: { version: 3; sources: string[]; mappings: string }
}

export interface LqTemplateDiagnostic {
	start: number
	end: number
	message: string
}

function escapeTag(tag: string): string {
	return tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Matches `<tag>`, `<tag> `, and `<tag><...>` (generic call, e.g. `lq<Row>`)
// before the template backtick. The generics body is validated as balanced
// `<>` brackets; failure to parse it falls back to treating the backtick as
// the template start is NOT done — an unbalanced `<` means no template.
function templateOpenRe(tag: string): RegExp {
	const bt = String.fromCharCode(96)
	return new RegExp(`${escapeTag(tag)}(?=\\s*(?:<[^${bt}]*>)?\\s*${bt})`, 'g')
}

function skipGenerics(source: string, i: number): number {
	// `i` is at or before the backtick; skip whitespace, then one balanced
	// `<...>` group if present. Returns the index of the backtick or -1.
	let j = i
	while (j < source.length && /\s/.test(source[j])) j++
	if (source[j] !== '<') return source[j] === '`' ? j : -1
	let depth = 0
	for (let k = j; k < source.length; k++) {
		const ch = source[k]
		if (ch === '`') return -1 // generics never contain a backtick
		if (ch === '<') depth++
		else if (ch === '>') {
			depth--
			if (depth === 0) {
				let m = k + 1
				while (m < source.length && /\s/.test(source[m])) m++
				return source[m] === '`' ? m : -1
			}
		}
	}
	return -1
}

export function findLqTemplates(
	source: string,
	tag = 'lq'
): { start: number; end: number; body: string }[] {
	const t = tag.length > 0 ? tag : 'lq'
	const out: { start: number; end: number; body: string }[] = []
	const re = templateOpenRe(t)
	for (let m: RegExpExecArray | null = re.exec(source); m !== null; m = re.exec(source)) {
		const open = skipGenerics(source, m.index + m[0].length)
		if (open === -1) {
			re.lastIndex = m.index + m[0].length
			continue
		}
		let i = open + 1
		let body = ''
		let closed = -1
		while (i < source.length) {
			const ch = source[i]
			if (ch === '\\') {
				body += ch + (source[i + 1] ?? '')
				i += 2
				continue
			}
			if (ch === '`') {
				closed = i
				break
			}
			body += ch
			i++
		}
		if (closed === -1) break
		out.push({ start: m.index, end: closed + 1, body })
		re.lastIndex = closed + 1
	}
	return out
}

/** Validate one template body with the SAME desugar path as the runtime. */
function validateBody(body: string): void {
	const { marked, count } = markSourcePlaceholders(body)
	const parsed = parseLqBody(marked, count)
	const markerRe = /\0(\d+)\0/g
	const sourceIdx = new Set<number>()
	for (const clause of parsed.clauses) {
		if ((clause.kind === 'from' && clause.index === 1) || clause.kind === 'join') {
			markerRe.lastIndex = 0
			const m = markerRe.exec(clause.text)
			if (m) sourceIdx.add(Number(m[1]))
		}
	}
	// v2 left-join reuses the same inner source as its join: also stubbed.
	const analysis = analyzeStructure(marked, count)
	if (analysis) {
		sourceIdx.add(analysis.sourceIndex)
		for (const op of analysis.ops) {
			if (op.type === 'join') sourceIdx.add(op.srcIndex)
			if (op.type === 'leftJoin') sourceIdx.add(op.innerSrc)
		}
	}
	const stubs: unknown[] = Array.from({ length: count }, (_, i) => (sourceIdx.has(i) ? [] : 0))
	desugar(marked, stubs).run()
}

export function validateSource(source: string, id: string, tag = 'lq'): string[] {
	const errors: string[] = []
	for (const t of findLqTemplates(source, tag)) {
		try {
			validateBody(t.body)
		} catch (e) {
			errors.push(`${id}: ${(e as Error).message}`)
		}
	}
	return errors
}

/** Validate templates and keep template ranges for editor/TS Server mapping. */
export function validateSourceWithRanges(
	source: string,
	id: string,
	tag = 'lq'
): LqTemplateDiagnostic[] {
	const out: LqTemplateDiagnostic[] = []
	for (const t of findLqTemplates(source, tag)) {
		try {
			validateBody(t.body)
		} catch (e) {
			out.push({ start: t.start, end: t.end, message: `${id}: ${(e as Error).message}` })
		}
	}
	return out
}

/**
 * Compile one template body to its method-call chain, or null when it is
 * not statically analyzable (falls back to the runtime tag). Shares the
 * `analyzeStructure` gate with validation, so anything that compiles also
 * validates and vice versa.
 */
export function compileBody(body: string): string | null {
	const { marked, exprs } = splitPlaceholders(body)
	const analysis = analyzeStructure(marked, exprs.length)
	if (!analysis) return null
	try {
		// Emitted lambdas must parse exactly as the runtime tag parses them.
		desugar(marked, analysisPlaceholders(analysis, exprs.length)).run()
	} catch {
		return null
	}
	return emitMethodCalls(analysis, marked, exprs)
}

function analysisPlaceholders(analysis: LqAnalysis, count: number): unknown[] {
	const srcs = new Set<number>([analysis.sourceIndex])
	for (const op of analysis.ops) {
		if (op.type === 'join') srcs.add(op.srcIndex)
		if (op.type === 'leftJoin') srcs.add(op.innerSrc)
	}
	return Array.from({ length: count }, (_, i) => (srcs.has(i) ? [] : 0))
}

/** Compile every statically analyzable template in `source`. */
export function compileSource(source: string, id: string, tag = 'lq'): LqCompiledTemplate[] {
	const out: LqCompiledTemplate[] = []
	for (const t of findLqTemplates(source, tag)) {
		const chain = compileBody(t.body)
		if (chain === null) continue
		out.push({
			start: t.start,
			end: t.end,
			code: chain,
			map: { version: 3, sources: [id], mappings: '' },
		})
	}
	return out
}

/** Minimal unplugin-compatible factory (works with vite/rollup/webpack/esbuild). */
export function lqPlugin(options: LqPluginOptions = {}): {
	name: string
	transform: (code: string, id: string) => unknown
} {
	const mode = options.mode ?? 'validate-only'
	const tag = options.tag ?? 'lq'
	return {
		name: 'unplugin-lq',
		transform(code: string, id: string) {
			if (!code.includes(tag)) return null
			const errors = validateSource(code, id, tag)
			if (errors.length > 0) {
				throw new Error(errors.join(NL2))
			}
			if (mode === 'compile') {
				const compiled = compileSource(code, id, tag)
				if (compiled.length === 0) return null
				let result = code
				for (let k = compiled.length - 1; k >= 0; k--) {
					const c = compiled[k]
					result = result.slice(0, c.start) + c.code + result.slice(c.end)
				}
				return { code: result, map: compiled[0].map }
			}
			return null
		},
	}
}

const NL2 = String.fromCharCode(10)

export default lqPlugin
