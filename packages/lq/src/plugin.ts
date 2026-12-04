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
import { type LqAnalysis, analyzeStructure, desugar, emitMethodCalls } from './desugar'
import { markSourcePlaceholders, parseLqBody, splitPlaceholders } from './parser'

export interface LqPluginOptions {
	mode?: 'validate-only' | 'compile'
}

export interface LqCompiledTemplate {
	start: number
	end: number
	code: string
	map: { version: 3; sources: string[]; mappings: string }
}

export function findLqTemplates(source: string): { start: number; end: number; body: string }[] {
	const out: { start: number; end: number; body: string }[] = []
	const re = /lq\s*`/g
	for (let m: RegExpExecArray | null = re.exec(source); m !== null; m = re.exec(source)) {
		const open = m.index + m[0].length - 1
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
	const parsed = parseLqBody(marked, count, 'v2')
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
	desugar(marked, stubs, 'v2').run()
}

export function validateSource(source: string, id: string): string[] {
	const errors: string[] = []
	for (const t of findLqTemplates(source)) {
		try {
			validateBody(t.body)
		} catch (e) {
			errors.push(`${id}: ${(e as Error).message}`)
		}
	}
	return errors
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
	desugar(marked, analysisPlaceholders(analysis, exprs.length), 'v2').run()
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
export function compileSource(source: string, id: string): LqCompiledTemplate[] {
	const out: LqCompiledTemplate[] = []
	for (const t of findLqTemplates(source)) {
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
	return {
		name: 'unplugin-lq',
		transform(code: string, id: string) {
			if (!code.includes('lq`') && !code.includes('lq `')) return null
			const errors = validateSource(code, id)
		if (errors.length > 0) {
				throw new Error(errors.join(NL2))
			}
			if (mode === 'compile') {
				const compiled = compileSource(code, id)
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
