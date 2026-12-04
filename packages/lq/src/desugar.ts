/**
 * Desugar a parsed `lq` template to existing `QuerySource` method calls.
 *
 * Design (per design.md):
 *  - fragment reuse via lambda wrapping: each `Expr` becomes
 *    `new Function('u', 'return (<frag>)')` over the *rewritten* fragment
 *    and is fed to the existing parse entry points
 *    (`parsePredicate` / `parseScalarLambda` / `parseObject` /
 *    `parseJoinResult` / `parseGroupResult` / `parseGroupJoinResult` /
 *    `parseValue(scope)`), so no new expression compiler exists;
 *  - value placeholders lower to inline JSON literals (primitives only) —
 *    array execution closes over the value, and the Knex engine emits them
 *    as `?` bindings (never interpolated identifiers), satisfying the
 *    provider-knex "never interpolate values" rule;
 *  - binding-time arity checks reject whole-lambda/object placeholders so
 *    non-primitive values fail explicitly instead of silently changing SQL.
 */

import { from as coreFrom, type QuerySource } from '@linq.ts/core'
import {
	parseGroupJoinResult,
	parseGroupResult,
	parseJoinResult,
	parseObject,
	parsePredicate,
	parseScalarLambda,
	parseValue,
} from '@linq.ts/core/provide'
import { parse } from 'acorn'
import {
	placeholderIndexAt as _placeholderIndexAt,
	isBareRangeRef,
	LqSyntaxError,
	matchDefaultIfEmpty,
	parseLqBody,
	sourcePlaceholderIndex,
	splitFromFragment,
	splitGroupFragment,
	splitJoinFragment,
	splitLetFragment,
	splitOrderbyKeys,
} from './parser'

void _placeholderIndexAt

function fail(index: number, kind: string, fragment: string, message: string): never {
	throw new LqSyntaxError(
		index,
		kind,
		fragment,
		`lq: clause ${index} (${kind}) ${message}: \`${fragment.trim()}\``
	)
}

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

/** Inline marker \0i\0 as a JSON literal (primitives only — see module doc). */
function inlinePlaceholders(
	fragment: string,
	values: unknown[],
	clauseIndex: number,
	kind: string
): string {
	return fragment.replace(/\0(\d+)\0/g, (_m, n) => {
		const v = values[Number(n)]
		if (v === undefined) return 'undefined'
		if (v === null) return 'null'
		const t = typeof v
		if (t === 'number' || t === 'string' || t === 'boolean') return JSON.stringify(v)
		fail(
			clauseIndex,
			kind,
			fragment,
			`placeholder \${${n}} holds a non-primitive value; only number/string/boolean/null/undefined may appear in expression position (pass collections via \`in \${src}\`)`
		)
		throw new Error('unreachable')
	})
}

function collectIdents(fragment: string): string[] {
	try {
		const ast = parse(`(${fragment})`, { ecmaVersion: 2020 })
		const out = new Set<string>()
		const walk = (node: unknown, parent: unknown): void => {
			if (node === null || typeof node !== 'object') return
			const n = node as Record<string, unknown>
			const p = parent as Record<string, unknown> | null
			if (n.type === 'Identifier') {
				// Skip non-computed member properties (`u.age` → only `u` is a variable).
				const isMemberProp =
					p !== null &&
					p.type === 'MemberExpression' &&
					(p.property as unknown) === node &&
					(p.computed as unknown) !== true
				const isObjKey =
					p !== null &&
					p.type === 'Property' &&
					(p.key as unknown) === node &&
					(p.computed as unknown) !== true
				if (!isMemberProp && !isObjKey) out.add(n.name as string)
			}
			for (const v of Object.values(n)) {
				if (Array.isArray(v)) {
					for (const x of v) walk(x, node)
				} else if (v !== null && typeof v === 'object') walk(v, node)
			}
		}
		walk(ast, null)
		return [...out]
	} catch {
		return []
	}
}

const JS_GLOBALS = new Set([
	'true',
	'false',
	'null',
	'undefined',
	'NaN',
	'Infinity',
	'Math',
	'Number',
	'String',
	'Boolean',
	'Date',
	'JSON',
	'Object',
	'Array',
	'isNaN',
	'isFinite',
	'parseInt',
	'parseFloat',
])

function checkIdents(
	fragment: string,
	rangeVars: ReadonlySet<string>,
	letVars: ReadonlyMap<string, string>,
	extra: ReadonlySet<string>,
	clauseIndex: number,
	kind: string
): void {
	const masked = maskStrings(fragment)
	const stripped = masked.replace(/\0\d+\0/g, '  ')
	for (const name of collectIdents(stripped)) {
		if (rangeVars.has(name) || letVars.has(name) || extra.has(name) || JS_GLOBALS.has(name))
			continue
		if (name in Math) continue
		fail(
			clauseIndex,
			kind,
			fragment,
			`unknown range variable '${name}' (visible: ${[...rangeVars].join(', ') || '(none)'}) — v2 keywords need v2 (join/group/let/second-from/into), otherwise check the spelling`
		)
	}
	try {
		parse(`(function(){ return (${fragment}); })`, { ecmaVersion: 2020 })
	} catch (e) {
		fail(clauseIndex, kind, fragment, `expression does not parse (${(e as Error).message})`)
	}
}

function applyLets(fragment: string, lets: ReadonlyMap<string, string>): string {
	let out = fragment
	for (const [name, expr] of lets) {
		const masked = maskStrings(out)
		let res = ''
		for (let i = 0; i < out.length; i++) {
			if (
				out.startsWith(name, i) &&
				(i === 0 || !/[A-Za-z0-9_]/.test(out[i - 1])) &&
				(i + name.length >= out.length || !/[A-Za-z0-9_]/.test(out[i + name.length]))
			) {
				if (masked[i] === ' ') {
					res += out[i]
					continue
				}
				res += `(${expr})`
				i += name.length - 1
			} else {
				res += out[i]
			}
		}
		out = res
	}
	return out
}

function makeLambda(paramNames: string[], bodyText: string): (...args: never[]) => unknown {
	const src = `(${paramNames.join(', ')}) => (${bodyText})`
	// eslint-disable-next-line @typescript-eslint/no-implied-eval
	return new Function(`return (${src});`)() as (...args: never[]) => unknown
}

function noMarkers(fragment: string, clauseIndex: number, kind: string): void {
	if (/\0\d+\0/.test(fragment)) {
		fail(
			clauseIndex,
			kind,
			fragment,
			'unexpected placeholder here — placeholders in this position must be the whole `in ${src}` source'
		)
	}
}

function isSelectManyTarget(srcText: string): boolean {
	return /\.[A-Za-z_][A-Za-z0-9_]*$/.test(srcText.trim())
}

export interface DesugarPlan<Output> {
	run(): QuerySource<Output>
	clauseCount: number
}

export interface LqOrderKey {
	key: string
	descending: boolean
}

export type LqEmitOp =
	| { type: 'where' }
	| { type: 'orderby'; keys: LqOrderKey[] }
	| { type: 'select' }
	| { type: 'pass' }
	| { type: 'let'; name: string }
	| { type: 'selectMany'; rangeVar: string; outerVar: string; member: string }
	| {
			type: 'join'
			rangeVar: string
			srcIndex: number
			outerKey: string
			innerKey: string
			intoVar: string | null
			outerVar: string
	  }
	| {
			type: 'leftJoin'
			rangeVar: string
			defaultText: string | null
			outerVar: string
			innerVar: string
			innerSrc: number
			outerKey: string
			innerKey: string
	  }
	| { type: 'group'; element: string; key: string; intoVar: string | null; scopeVar: string }
	| { type: 'selectInto'; expr: string; intoVar: string }
/** Structural analysis of a template: provider-free, values-free. */
export interface LqAnalysis {
	rangeVar: string
	sourceIndex: number
	ops: LqEmitOp[]
	lets: Record<string, string>
}

export function desugar<Output>(
	body: string,
	values: unknown[],
	version: 'v1' | 'v2' = 'v2'
): DesugarPlan<Output> {
	const parsed = parseLqBody(body, values.length, version)
	const clauses = parsed.clauses
	if (parsed.maxPlaceholder >= values.length) {
		throw new LqSyntaxError(
			clauses.length,
			'select',
			'',
			`lq: template references \${${parsed.maxPlaceholder}} but only ${values.length} value(s) were supplied`
		)
	}
	// ---- structural validation pass (no provider needed) ----
	const rangeVars = new Set<string>()
	const lets = new Map<string, string>()
	let fromCount = 0
	let selectSeen = false
	let groupContinuation: string | null = null
	interface JoinInfo {
		rangeVar: string
		srcIdx: number | null
		srcText: string
		intoVar: string | null
		outerVar: string
		outerKey: string
		innerKey: string
	}
	const pendingJoins: JoinInfo[] = []
	interface Op {
		type: string
		[k: string]: unknown
	}
	const ops: Op[] = []
	for (const clause of clauses) {
		const { index, kind, text } = clause
		const frag = text.trim()
		if (kind === 'from') {
			fromCount++
			if (selectSeen) fail(index, kind, text, 'no clause may follow the terminal `select`')
			const dif = matchDefaultIfEmpty(frag)
			if (dif) {
				if (pendingJoins.length === 0)
					fail(
						index,
						kind,
						text,
						'`from ... in <g>.DefaultIfEmpty()` needs a preceding `join ... into <g>` for the same group'
					)
				const j = pendingJoins[pendingJoins.length - 1]
				if (dif.groupVar !== j.intoVar)
					fail(
						index,
						kind,
						text,
						`'${dif.groupVar}.DefaultIfEmpty()' does not match the pending \`join ... into ${j.intoVar}\``
					)
				if (fromCount > 2 || rangeVars.size > 1)
					fail(
						index,
						kind,
						text,
						'left-join `from` after `join...into` supports only a single base range variable'
					)
				noMarkers(dif.defaultText ?? '', index, kind)
				if (dif.defaultText)
					checkIdents(
						applyLets(dif.defaultText, lets),
						rangeVars,
						lets,
						new Set([dif.rangeVar]),
						index,
						kind
					)
				ops.push({
					type: 'leftJoin',
					clauseIndex: index,
					text,
					join: j,
					rangeVar: dif.rangeVar,
					defaultText: dif.defaultText,
				})
				rangeVars.add(dif.rangeVar)
				continue
			}
			const parts = splitFromFragment(frag)
			if (!parts)
				fail(
					index,
					kind,
					text,
					'expected `from <var> in ${src}` (or `from <var> in <group>.DefaultIfEmpty()`)'
				)
			if (fromCount === 1) {
				const srcIdx = sourcePlaceholderIndex(parts.source)
				if (srcIdx === null)
					fail(index, kind, text, 'the first `from` source must be exactly one ${...} placeholder')
				if (srcIdx >= values.length)
					fail(
						index,
						kind,
						text,
						`placeholder \${${srcIdx}} is out of range (${values.length} value(s) supplied)`
					)
				ops.push({ type: 'base', clauseIndex: index, text, rangeVar: parts.rangeVar, srcIdx })
				rangeVars.add(parts.rangeVar)
			} else {
				const selParts = splitFromFragment(frag)
				if (!selParts) fail(index, kind, text, 'expected `from <var> in <outer>.<member>`')
				const srcIdx = sourcePlaceholderIndex(selParts.source)
				if (srcIdx !== null)
					fail(
						index,
						kind,
						text,
						'only the first `from` takes a ${...} source — later `from` must be `from <v> in <outer>.<member>` (selectMany)'
					)
				const mm = selParts.source
					.trim()
					.match(/^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/)
				if (!mm)
					fail(
						index,
						kind,
						text,
						'second `from` must be `from <v> in <outer>.<member>` (selectMany over a member)'
					)
				if (!rangeVars.has(mm[1])) fail(index, kind, text, `unknown range variable '${mm[1]}'`)
				if (version === 'v1')
					fail(
						index,
						kind,
						text,
						'needs v2 (second `from` is not in v1) — use method syntax `.selectMany()`'
					)
				ops.push({
					type: 'selectMany',
					clauseIndex: index,
					text,
					rangeVar: selParts.rangeVar,
					outerVar: mm[1],
					member: mm[2],
				})
				rangeVars.add(selParts.rangeVar)
			}
			continue
		}
		if (kind === 'let') {
			if (version === 'v1')
				fail(
					index,
					kind,
					text,
					'needs v2 (`let` is not in v1) — inline the expression in method syntax'
				)
			if (selectSeen) fail(index, kind, text, 'no clause may follow the terminal `select`')
			const s = splitLetFragment(frag)
			if (!s) fail(index, kind, text, 'expected `let <name> = <expr>`')
			if (rangeVars.has(s.name))
				fail(index, kind, text, `let name '${s.name}' shadows a range variable`)
			noMarkers(s.expr, index, kind)
			checkIdents(applyLets(s.expr, lets), rangeVars, lets, new Set(), index, kind)
			lets.set(s.name, `(${applyLets(s.expr, lets)})`)
			ops.push({ type: 'let', clauseIndex: index, text, name: s.name })
			continue
		}
		if (kind === 'where') {
			if (selectSeen) fail(index, kind, text, 'no clause may follow the terminal `select`')
			ops.push({ type: 'where', clauseIndex: index, text })
			continue
		}
		if (kind === 'orderby') {
			if (selectSeen) fail(index, kind, text, 'no clause may follow the terminal `select`')
			const keys = splitOrderbyKeys(frag)
			if (keys.length === 0 || keys.some((k) => !k.key))
				fail(index, kind, text, 'expected `orderby <key> [ascending|descending] (, ...)`')
			ops.push({ type: 'orderby', clauseIndex: index, text, keys })
			continue
		}
		if (kind === 'join') {
			if (version === 'v1')
				fail(index, kind, text, 'needs v2 (`join` is not in v1) — use method syntax `.join()`')
			if (selectSeen) fail(index, kind, text, 'no clause may follow the terminal `select`')
			const s = splitJoinFragment(frag)
			if (!s)
				fail(index, kind, text, 'expected `join <v> in ${src} on <ok> equals <ik> [into <g>]`')
			const srcIdx = sourcePlaceholderIndex(s.srcText)
			if (srcIdx === null)
				fail(index, kind, text, 'the `join` source must be exactly one ${...} placeholder')
			if (srcIdx >= values.length)
				fail(
					index,
					kind,
					text,
					`placeholder \${${srcIdx}} is out of range (${values.length} value(s) supplied)`
				)
			if (isSelectManyTarget(s.srcText))
				fail(
					index,
					kind,
					text,
					'join source must be a placeholder, not a member path — use second-`from` for member paths'
				)
			ops.push({
				type: s.intoVar ? 'groupJoin' : 'join',
				clauseIndex: index,
				text,
				rangeVar: s.rangeVar,
				srcIdx,
				outerKey: s.outerKey,
				innerKey: s.innerKey,
				intoVar: s.intoVar,
			})
			if (s.intoVar) {
				if ([...rangeVars].some((v) => v === s.intoVar))
					fail(index, kind, text, `join group name '${s.intoVar}' shadows a range variable`)
				pendingJoins.push({
					rangeVar: s.rangeVar,
					srcIdx,
					srcText: s.srcText,
					intoVar: s.intoVar,
					outerVar: [...rangeVars][0],
					outerKey: s.outerKey,
					innerKey: s.innerKey,
				})
			} else {
				rangeVars.add(s.rangeVar)
			}
			continue
		}
		if (kind === 'group') {
			if (version === 'v1')
				fail(index, kind, text, 'needs v2 (`group` is not in v1) — use method syntax `.groupBy()`')
			if (selectSeen) fail(index, kind, text, 'no clause may follow the terminal `select`')
			const s = splitGroupFragment(frag)
			if (!s) fail(index, kind, text, 'expected `group <elem> by <key> [into <g>]`')
			ops.push({
				type: 'group',
				clauseIndex: index,
				text,
				element: s.element,
				key: s.key,
				intoVar: s.intoVar,
			})
			if (s.intoVar) {
				groupContinuation = s.intoVar
				rangeVars.clear()
				rangeVars.add(s.intoVar)
			} else {
				selectSeen = true
			}
			continue
		}
		if (kind === 'select') {
			if (selectSeen)
				fail(
					index,
					kind,
					text,
					'only one terminal `select` is allowed (use `into` continuations for v2 queries)'
				)
			const intoSplit = splitTopLevelIntoSelect(frag)
			if (intoSplit) {
				selectSeen = false
				ops.push({
					type: 'selectInto',
					clauseIndex: index,
					text,
					expr: intoSplit[0].trim(),
					intoVar: intoSplit[1].trim(),
				})
				if (
					!/^[A-Za-z_][A-Za-z0-9_]*$/.test(
						(ops[ops.length - 1] as Record<string, unknown>).intoVar as string
					)
				)
					fail(index, kind, text, 'expected `select <expr> into <g>`')
				groupContinuation = (ops[ops.length - 1] as Record<string, unknown>).intoVar as string
				rangeVars.clear()
				rangeVars.add(groupContinuation)
			} else {
				selectSeen = true
				ops.push({ type: 'select', clauseIndex: index, text })
			}
			continue
		}
		fail(index, kind, text, `unsupported clause`)
	}
	if (!ops.some((o) => o.type === 'select' || o.type === 'group')) {
		fail(
			clauses[clauses.length - 1].index,
			clauses[clauses.length - 1].kind,
			clauses[clauses.length - 1].text,
			'a query must end with `select` (or `group...by`)'
		)
	}
	return {
		clauseCount: clauses.length,
		run() {
			const baseOp = ops.find((o) => o.type === 'base') as unknown as { srcIdx: number } | undefined
			const base = baseOp ? values[baseOp.srcIdx] : undefined
			return executeOps(base, ops, values, lets, version) as QuerySource<Output>
		},
	}
}

/**
 * Provider-free, value-free structural analysis shared by validation and
 * compile emission. Runs the SAME clause splitter/sequence checks as
 * `desugar` (v1 slice only): single `from`, repeatable `where`, one
 * `orderby`, terminal `select`. Returns null for anything outside the v1
 * slice (second-`from`, `let`, `join`, `group`, continuations, member-path
 * or placeholder sources beyond the base) so compile mode can fall back
 * to the runtime tag.
 */
export function analyzeStructure(body: string, valuesLength: number): LqAnalysis | null {
	try {
		return analyzeStructureInner(body, valuesLength)
	} catch {
		// Any desugar validation error means: not statically analyzable.
		return null
	}
}

/**
 * Full v1+v2 structural analysis. Mirrors the `desugar` validation pass
 * clause-for-clause (same splitters, same order/scope rules), minus value
 * binding: no `in ${...}` arity checks, no expression evaluation. Anything
 * it accepts, `desugar` also accepts — the plugin double-checks by running
 * `desugar` with stub values, so emission never diverges from runtime.
 */
function analyzeStructureInner(body: string, valuesLength: number): LqAnalysis | null {
	const parsed = parseLqBody(body, valuesLength, 'v2')
	if (parsed.clauses.length === 0 || parsed.clauses[0].kind !== 'from') return null
	const rangeVars = new Set<string>()
	const lets: Record<string, string> = {}
	const pendingJoins: {
		intoVar: string
		outerVar: string
		srcIdx: number
		outerKey: string
		innerKey: string
	}[] = []
	const ops: LqEmitOp[] = []
	let rangeVar = ''
	let sourceIndex = -1
	let fromCount = 0
	let selectSeen = false
	const parseable = (frag: string): boolean => {
		try {
			parse(`(function(){ return (${frag}); })`, { ecmaVersion: 2020 })
			return true
		} catch {
			return false
		}
	}
	for (const clause of parsed.clauses) {
		const { index, kind, text } = clause
		void index
		const frag = text.trim()
		if (kind === 'from') {
			fromCount++
			if (selectSeen) return null
			const dif = matchDefaultIfEmpty(frag)
			if (dif) {
				if (pendingJoins.length === 0 || fromCount > 2 || rangeVars.size > 1) return null
				const j = pendingJoins[pendingJoins.length - 1]
				if (dif.groupVar !== j.intoVar) return null
				if (dif.defaultText !== null && !parseable(dif.defaultText)) return null
				ops.push({
					type: 'leftJoin',
					rangeVar: dif.rangeVar,
					defaultText: dif.defaultText,
					outerVar: j.outerVar,
					innerVar: dif.rangeVar,
					innerSrc: j.srcIdx,
					outerKey: j.outerKey,
					innerKey: j.innerKey,
				})
				rangeVars.add(dif.rangeVar)
				continue
			}
			const parts = splitFromFragment(frag)
			if (!parts) return null
			if (fromCount === 1) {
				const srcIdx = sourcePlaceholderIndex(parts.source)
				if (srcIdx === null || parts.source.trim() !== `\0${srcIdx}\0`) return null
				rangeVar = parts.rangeVar
				sourceIndex = srcIdx
				rangeVars.add(parts.rangeVar)
			} else {
				const selParts = splitFromFragment(frag)
				if (!selParts) return null
				if (sourcePlaceholderIndex(selParts.source) !== null) return null
				const mm = selParts.source
					.trim()
					.match(/^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/)
				if (!mm || !rangeVars.has(mm[1])) return null
				if (outerUsedLater(parsed.clauses, parsed.clauses.indexOf(clause), mm[1])) return null
				ops.push({
					type: 'selectMany',
					rangeVar: selParts.rangeVar,
					outerVar: mm[1],
					member: mm[2],
				})
				rangeVars.add(selParts.rangeVar)
			}
			continue
		}
		if (kind === 'let') {
			if (selectSeen) return null
			const s = splitLetFragment(frag)
			if (!s || rangeVars.has(s.name) || !parseable(s.expr)) return null
			lets[s.name] = s.expr
			ops.push({ type: 'let', name: s.name })
			continue
		}
		if (kind === 'where') {
			if (selectSeen || !parseable(expandLets(frag, lets))) return null
			ops.push({ type: 'where' })
			continue
		}
		if (kind === 'join') {
			if (selectSeen) return null
			const s = splitJoinFragment(frag)
			if (!s) return null
			const srcIdx = sourcePlaceholderIndex(s.srcText)
			if (srcIdx === null || s.srcText.trim() !== `\0${srcIdx}\0`) return null
			if (isSelectManyTarget(s.srcText)) return null
			if (!parseable(expandLets(s.outerKey, lets)) || !parseable(expandLets(s.innerKey, lets)))
				return null
			ops.push({
				type: 'join',
				rangeVar: s.rangeVar,
				srcIndex: srcIdx,
				outerKey: s.outerKey,
				innerKey: s.innerKey,
				intoVar: s.intoVar,
				outerVar: [...rangeVars][0] ?? rangeVar,
			})
			if (s.intoVar) {
				if (rangeVars.has(s.intoVar)) return null
				pendingJoins.push({
					intoVar: s.intoVar,
					outerVar: [...rangeVars][0] ?? rangeVar,
					srcIdx,
					outerKey: s.outerKey,
					innerKey: s.innerKey,
				})
			} else {
				rangeVars.add(s.rangeVar)
			}
			continue
		}
		if (kind === 'group') {
			if (selectSeen) return null
			const s = splitGroupFragment(frag)
			if (!s || !parseable(expandLets(s.element, lets)) || !parseable(expandLets(s.key, lets)))
				return null
			ops.push({
				type: 'group',
				element: s.element,
				key: s.key,
				intoVar: s.intoVar,
				scopeVar: [...rangeVars][0] ?? rangeVar,
			})
			if (s.intoVar) {
				rangeVars.clear()
				rangeVars.add(s.intoVar)
			} else {
				selectSeen = true
			}
			continue
		}
		if (kind === 'orderby') {
			if (selectSeen || ops.some((o) => o.type === 'orderby' || o.type === 'select')) return null
			const keys = splitOrderbyKeys(frag)
			if (
				keys.length === 0 ||
				keys.some((k) => !k.key) ||
				keys.some((k) => !parseable(expandLets(k.key, lets)))
			)
				return null
			ops.push({ type: 'orderby', keys })
			continue
		}
		if (kind === 'select') {
			if (selectSeen) return null
			const intoSplit = splitTopLevelIntoSelect(frag)
			if (intoSplit) {
				const expr = intoSplit[0].trim()
				const intoVar = intoSplit[1].trim()
				if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(intoVar) || !parseable(expandLets(expr, lets)))
					return null
				selectSeen = false
				ops.push({ type: 'selectInto', expr, intoVar })
				rangeVars.clear()
				rangeVars.add(intoVar)
			} else {
				if (!parseable(expandLets(frag, lets))) return null
				selectSeen = true
				ops.push({ type: 'select' })
			}
			continue
		}
		return null
	}
	if (ops.length === 0) return null
	const last = ops[ops.length - 1]
	if (last.type !== 'select' && last.type !== 'group') return null
	if (sourceIndex < 0) return null
	return { rangeVar, sourceIndex, ops, lets }
}

/** Expand `let` bindings textually (analysis copy of `applyLets`). */
function expandLets(fragment: string, lets: Record<string, string>): string {
	let out = fragment
	for (const name of Object.keys(lets)) {
		const expr = lets[name]
		const masked = maskStrings(out)
		let res = ''
		for (let i = 0; i < out.length; i++) {
			if (
				out.startsWith(name, i) &&
				(i === 0 || !wordChar(out[i - 1])) &&
				(i + name.length >= out.length || !wordChar(out[i + name.length]))
			) {
				if (masked[i] === ' ') {
					res += out[i]
					continue
				}
				res += `(${expr})`
				i += name.length - 1
			} else {
				res += out[i]
			}
		}
		out = res
	}
	return out
}

function wordChar(ch: string): boolean {
	return /[A-Za-z0-9_]/.test(ch)
}

/** True when `name` appears as a bare identifier in any later clause. */
function outerUsedLater(clauses: { text: string }[], fromIdx: number, name: string): boolean {
	for (let i = fromIdx + 1; i < clauses.length; i++) {
		const masked = maskStrings(clauses[i].text)
		for (let p = 0; p + name.length <= clauses[i].text.length; p++) {
			if (
				clauses[i].text.startsWith(name, p) &&
				(p === 0 || !wordChar(clauses[i].text[p - 1])) &&
				(p + name.length >= clauses[i].text.length || !wordChar(clauses[i].text[p + name.length]))
			) {
				if (masked[p] !== ' ') return true
			}
		}
	}
	return false
}

/**
 * Emit the equivalent method-call chain for a statically analyzable
 * template. `exprs` are the verbatim `${...}` expressions from
 * `splitPlaceholders` (index-aligned with NUL markers). The base source
 * emits verbatim; every other placeholder splices verbatim inside its
 * fragment, so binding semantics match the runtime tag (expression
 * re-evaluated per call — the supported shape is pure value references).
 *
 * Returns the chain text (`from(...)...select(...)`); the caller (plugin)
 * owns imports and the call wrapper.
 */
export function emitMethodCalls(analysis: LqAnalysis, markedBody: string, exprs: string[]): string {
	const letsMap = new Map<string, string>(Object.entries(analysis.lets))
	const splice = (frag: string): string => {
		const withLets = applyLets(frag, letsMap)
		return withLets.replace(/\0(\d+)\0/g, (_m, n) => exprs[Number(n)] ?? 'undefined')
	}
	const r0 = analysis.rangeVar
	const baseExpr = exprs[analysis.sourceIndex]
	const parts: string[] = [`((__base) => ((__base !== null && typeof __base === 'object' && typeof __base.where === 'function' && typeof __base.select === 'function') ? __base : from(__base))`]
	let scope: string[] = [r0]
	type EmitJoinStash = {
		mode: 'inner' | 'left' | 'groupJoin'
		outerVar: string
		midVar: string
		groupVar: string | null
		innerSrc: string | null
		ok: string | null
		ik: string | null
		leftOp?: Extract<LqEmitOp, { type: 'leftJoin' }>
	}
	let joinStash: EmitJoinStash | null = null
	const groupKeys: { keyFrag: string; scopeVar: string; intoVar: string | null }[] = []
	const clauses = parseLqBody(markedBody, exprs.length, 'v2').clauses
	for (let k = 0; k < analysis.ops.length; k++) {
		const op = analysis.ops[k]
		const clauseText = clauses[k + 1].text.trim()
		if (op.type === 'let') continue
		if (op.type === 'where') {
			parts.push(`.where((${scope[0]}) => (${splice(clauseText)}))`)
			continue
		}
		if (op.type === 'orderby') {
			const keys = splitOrderbyKeys(clauseText)
			keys.forEach((kk, ki) => {
				const method =
					ki === 0
						? kk.descending
							? 'orderByDescending'
							: 'orderBy'
						: kk.descending
							? 'thenByDescending'
							: 'thenBy'
				parts.push(`.${method}((${scope[0]}) => (${splice(kk.key)}))`)
			})
			continue
		}
		if (op.type === 'selectMany') {
			parts.push(`.selectMany((${op.outerVar}) => (${op.outerVar}.${op.member}))`)
			scope = [op.rangeVar]
			continue
		}
		if (op.type === 'join') {
			const innerSrc = exprs[op.srcIndex]
			const ok = splice(op.outerKey)
			const ik = splice(op.innerKey)
			if (op.intoVar) {
				joinStash = {
					mode: 'groupJoin',
					outerVar: op.outerVar,
					midVar: op.rangeVar,
					groupVar: op.intoVar,
					innerSrc,
					ok,
					ik,
				}
				scope = [op.intoVar]
			} else {
				joinStash = {
					mode: 'inner',
					outerVar: op.outerVar,
					midVar: op.rangeVar,
					groupVar: null,
					innerSrc,
					ok,
					ik,
				}
				scope = ['__join']
			}
			continue
		}
		if (op.type === 'leftJoin') {
			const innerSrc = exprs[op.innerSrc]
			const ok = splice(op.outerKey)
			const ik = splice(op.innerKey)
			joinStash = {
				mode: 'left',
				outerVar: op.outerVar,
				midVar: op.innerVar,
				groupVar: null,
				innerSrc,
				ok,
				ik,
			}
			scope = ['__join']
			continue
		}
		if (op.type === 'group') {
			const keyFrag = splice(op.key)
			groupKeys.push({ keyFrag, scopeVar: scope[0], intoVar: op.intoVar })
			if (op.intoVar) {
				scope = [op.intoVar]
			} else {
				scope = ['__grouprow']
			}
			continue
		}
		if (op.type === 'selectInto') {
			const sel = splice(op.expr)
			parts.push(`.select((${scope[0]}) => (${sel}))`)
			scope = [op.intoVar]
			continue
		}
		if (op.type === 'select') {
			const sel = splice(clauseText)
			const pendingGroup = findPendingGroupOp(analysis.ops, k)
			if (pendingGroup) {
				const gk = groupKeys[groupKeys.length - 1]
				const alias = pendingGroup.intoVar ?? pendingGroup.scopeVar
				const rewritten = rewriteGroupAlias(sel, alias)
				parts.push(
					`.groupBy((${pendingGroup.scopeVar}) => (${gk.keyFrag}), (key, items) => (${rewritten}))`
				)
				scope = ['__grouprow']
				continue
			}
			if (joinStash) {
				const st = joinStash
				joinStash = null
				if (st.mode === 'groupJoin' && st.groupVar) {
					parts.push(
						`.groupJoin(${st.innerSrc}, (${st.outerVar}) => (${st.ok}), (${st.midVar}) => (${st.ik}), (${st.outerVar}, ${st.groupVar}) => (${sel}))`
					)
					scope = ['__groupjoinrow']
					continue
				}
				if (
					(st.mode === 'inner' || st.mode === 'left') &&
					st.innerSrc !== null &&
					st.ok !== null &&
					st.ik !== null
				) {
					const modeArg = st.mode === 'left' ? `, 'left'` : ''
					const isObj = sel.trim().startsWith('{')
					const resultSel = isObj
						? `(${st.outerVar}, ${st.midVar}) => (${sel})`
						: `(${st.outerVar}, ${st.midVar}) => ({ __result: (${sel}) })`
					parts.push(
						`.join(${st.innerSrc}, (${st.outerVar}) => (${st.ok}), (${st.midVar}) => (${st.ik}), ${resultSel}${modeArg})`
					)
					if (!isObj) parts.push(`.select((r) => (r.__result))`)
					scope = ['__result']
					continue
				}
			}
			parts.push(`.select((${scope[0]}) => (${sel}))`)
			scope = ['__result']
		}
	}
	return parts.join('') + `)(${baseExpr})`
}

/** Nearest unconsumed `group` before select op `k`, mirroring `findPendingGroup`. */
function findPendingGroupOp(
	ops: LqEmitOp[],
	selectIdx: number
): Extract<LqEmitOp, { type: 'group' }> | null {
	for (let i = selectIdx - 1; i >= 0; i--) {
		const o = ops[i]
		if (o.type === 'group') return o
		if (o.type === 'select' || o.type === 'selectInto') break
	}
	return null
}

/** Rewrite `alias.key` → `key`, `alias.<agg>` → `items.<agg>` for group selects. */
function rewriteGroupAlias(frag: string, alias: string): string {
	const out = frag
	const masked = maskStrings(out)
	let res = ''
	for (let i = 0; i < out.length; i++) {
		if (
			out.startsWith(alias, i) &&
			(i === 0 || !wordChar(out[i - 1])) &&
			out[i + alias.length] === '.' &&
			masked[i] !== ' '
		) {
			let j = i + alias.length + 1
			let prop = ''
			while (j < out.length && /[A-Za-z0-9_]/.test(out[j])) {
				prop += out[j]
				j++
			}
			res += prop === 'key' ? 'key' : `items.${prop}`
			i = j - 1
			continue
		}
		res += out[i]
	}
	return res
}
function splitTopLevelIntoSelect(frag: string): [string, string] | null {
	const masked = maskStrings(frag)
	let dp = 0
	let db = 0
	let dbr = 0
	for (let i = 0; i < frag.length; i++) {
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
			frag.startsWith('into', i) &&
			(i === 0 || !/[A-Za-z0-9_]/.test(frag[i - 1])) &&
			(i + 4 >= frag.length || !/[A-Za-z0-9_]/.test(frag[i + 4]))
		) {
			return [frag.slice(0, i), frag.slice(i + 4)]
		}
	}
	return null
}

function providerOf(base: unknown): 'array' | 'knex' {
	if (Array.isArray(base)) return 'array'
	const b = base as Record<string, unknown>
	if (
		b !== null &&
		typeof b === 'object' &&
		(typeof (b as Record<string, unknown>).toSQL === 'function' ||
			typeof (b as Record<string, unknown>).toQueryPlan === 'function')
	) {
		return 'knex'
	}
	return 'array'
}

function executeOps(
	base: unknown,
	ops: Record<string, unknown>[],
	values: unknown[],
	lets: Map<string, string>,
	_version: string
): unknown {
	let current: unknown = base
	let scope: string[] = []
	// active lets for textual expansion
	const activeLets = new Map(lets)
	const isArrayProvider = providerOf(baseForProvider(base, ops, values)) === 'array'
	void isArrayProvider
	for (const op of ops) {
		const type = op.type as string
		const clauseIndex = op.clauseIndex as number
		const text = op.text as string
		const kind =
			type === 'base' || type === 'selectMany' || type === 'leftJoin'
				? 'from'
				: type === 'selectInto'
					? 'select'
					: type === 'groupJoin'
						? 'join'
						: type
		if (type === 'base') {
			const srcIdx = op.srcIdx as number
			const v = values[srcIdx]
			scope = [op.rangeVar as string]
			if (Array.isArray(v)) {
				current = fromRows(v)
			} else if (isQuerySource(v)) {
				current = v
			} else {
				fail(
					clauseIndex,
					'from',
					text,
					`source \${${srcIdx}} must be Input[] | SubQuerySource | QuerySource (got ${describeValue(v)})`
				)
			}
			continue
		}
		if (type === 'let') continue
		if (type === 'where') {
			const frag = applyLets(inlinePlaceholders(text, values, clauseIndex, 'where'), activeLets)
			checkIdents(frag, new Set(scope), activeLets, new Set(), clauseIndex, 'where')
			const lambda = makeLambda(scope.slice(0, 1).length === 1 ? [scope[0]] : scope, frag)
			try {
				parsePredicate(lambda as (item: never) => boolean)
			} catch (e) {
				throw wrapParseError(e, clauseIndex, 'where', text)
			}
			current = callWhere(current, lambda, clauseIndex, text)
			continue
		}
		if (type === 'orderby') {
			const keys = op.keys as { key: string; descending: boolean }[]
			keys.forEach((k, ki) => {
				const frag = applyLets(
					inlinePlaceholders(k.key, values, clauseIndex, 'orderby'),
					activeLets
				)
				checkIdents(frag, new Set(scope), activeLets, new Set(), clauseIndex, 'orderby')
				const lambda = makeLambda([scope[0]], frag)
				try {
					parseScalarLambda(lambda as (item: never) => unknown)
				} catch (e) {
					throw wrapParseError(e, clauseIndex, 'orderby', text)
				}
				const method =
					ki === 0
						? k.descending
							? 'orderByDescending'
							: 'orderBy'
						: k.descending
							? 'thenByDescending'
							: 'thenBy'
				current = (current as Record<string, (...a: unknown[]) => unknown>)[method](lambda)
			})
			continue
		}
		if (type === 'selectMany') {
			const outerVar = op.outerVar as string
			const member = op.member as string
			const rangeVar = op.rangeVar as string
			if (!scope.includes(outerVar))
				fail(clauseIndex, 'from', text, `unknown range variable '${outerVar}'`)
			const laterUsesOuter = opsAfterUse(ops, op, scope[0])
			const selLambda = makeLambda([scope[0]], `${scope[0]}.${member}`)
			try {
				parseScalarLambda(selLambda as (item: never) => unknown)
			} catch (e) {
				throw wrapParseError(e, clauseIndex, 'from', text)
			}
			if (providerOf(current) === 'knex') {
				fail(
					clauseIndex,
					'from',
					text,
					'second `from` (selectMany) is not supported on Knex — use `join` or materialize with toArray() first'
				)
			}
			if (laterUsesOuter) {
				// tuple-carry: keep outer alive for later multi-var fragments
				const carry = makeLambda(
					[scope[0]],
					`{ __outer: ${scope[0]}, ${rangeVar}: ${scope[0]}.${member} }`
				)
				current = callSelect(current, carry, clauseIndex, text)
				scope = ['__pair']
				;(op as Record<string, unknown>).__carried = true
				;(op as Record<string, unknown>).__outerVar = outerVar
				;(op as Record<string, unknown>).__innerVar = rangeVar
			} else {
				current = callSelectMany(current, selLambda, clauseIndex, text)
				scope = [rangeVar]
			}
			continue
		}
		if (type === 'join' || type === 'groupJoin') {
			const rangeVar = op.rangeVar as string
			const srcIdx = op.srcIdx as number
			const outerKeyFrag = applyLets(
				inlinePlaceholders(op.outerKey as string, values, clauseIndex, 'join'),
				activeLets
			)
			const innerKeyFrag = applyLets(
				inlinePlaceholders(op.innerKey as string, values, clauseIndex, 'join'),
				activeLets
			)
			checkIdents(outerKeyFrag, new Set(scope), activeLets, new Set(), clauseIndex, 'join')
			noMarkers(outerKeyFrag, clauseIndex, 'join')
			noMarkers(innerKeyFrag, clauseIndex, 'join')
			// inner key may reference the new range var
			checkIdents(
				innerKeyFrag,
				new Set([...scope, rangeVar]),
				activeLets,
				new Set(),
				clauseIndex,
				'join'
			)
			const innerVal = values[srcIdx]
			const outerVar = scope[0]
			const okLambda = makeScopedLambda(outerVar, outerKeyFrag)
			const ikLambda = makeScopedLambda(rangeVar, innerKeyFrag)
			try {
				parseValue(okLambda as (item: never) => unknown, 'outer')
			} catch (e) {
				throw wrapParseError(e, clauseIndex, 'join', text)
			}
			try {
				parseValue(ikLambda as (item: never) => unknown, 'inner')
			} catch (e) {
				throw wrapParseError(e, clauseIndex, 'join', text)
			}
			if (type === 'join') {
				current = callJoin(current, innerVal, okLambda, ikLambda, 'inner', clauseIndex, text)
				scope = ['__join']
				;(op as Record<string, unknown>).__joinOuter = outerVar
				;(op as Record<string, unknown>).__joinInner = rangeVar
			} else {
				current = callGroupJoin(current, innerVal, okLambda, ikLambda, clauseIndex, text)
				scope = [op.intoVar as string]
				;(op as Record<string, unknown>).__groupJoinOuter = outerVar
				;(op as Record<string, unknown>).__groupJoinInner = rangeVar
				;(op as Record<string, unknown>).__groupJoinGroup = op.intoVar as string
			}
			continue
		}
		if (type === 'leftJoin') {
			// Unwrap a pending groupJoin stash: the real chainable is inside.
			const gjStash = (current as Record<string, unknown>)?.__groupJoinPending as unknown as
				| { current: unknown; realInner: unknown; ok: unknown; ik: unknown }
				| undefined
			if (gjStash) current = gjStash.current
			const j = op.join as {
				rangeVar: string
				srcIdx: number | null
				srcText: string
				intoVar: string | null
				outerVar: string
				outerKey: string
				innerKey: string
			}
			const rangeVar = op.rangeVar as string
			const innerVal = j.srcIdx !== null && j.srcIdx !== undefined ? values[j.srcIdx] : undefined
			const outerVar =
				scope[0] === '__join'
					? (((ops.find((o) => o.type === 'join') as Record<string, unknown> | undefined)
							?.__joinOuter as string) ?? j.outerVar)
					: scope[0]
			const okLambda = makeScopedLambda(
				j.outerVar ?? outerVar,
				applyLets(inlinePlaceholders(j.outerKey, values, clauseIndex, 'from'), activeLets)
			)
			const ikLambda = makeScopedLambda(
				j.rangeVar,
				applyLets(inlinePlaceholders(j.innerKey, values, clauseIndex, 'from'), activeLets)
			)
			current = callJoin(current, innerVal, okLambda, ikLambda, 'left', clauseIndex, text)
			scope = ['__join']
			;(op as Record<string, unknown>).__joinOuter = j.outerVar ?? outerVar
			;(op as Record<string, unknown>).__joinInner = rangeVar
			const dft = op.defaultText as string | null
			if (dft) {
				const dFrag = applyLets(inlinePlaceholders(dft, values, clauseIndex, 'from'), activeLets)
				;(op as Record<string, unknown>).__defaultText = dFrag
			}
			continue
		}
		if (type === 'group') {
			const elemFrag = applyLets(
				inlinePlaceholders(op.element as string, values, clauseIndex, 'group'),
				activeLets
			)
			const keyFrag = applyLets(
				inlinePlaceholders(op.key as string, values, clauseIndex, 'group'),
				activeLets
			)
			checkIdents(elemFrag, new Set(scope), activeLets, new Set(), clauseIndex, 'group')
			checkIdents(keyFrag, new Set(scope), activeLets, new Set(), clauseIndex, 'group')
			const keyLambda = makeLambda([scope[0]], keyFrag)
			try {
				parseValue(keyLambda as (item: never) => unknown)
			} catch (e) {
				throw wrapParseError(e, clauseIndex, 'group', text)
			}
			// element must reference scope (validated); keyLambda reuse for element when element is the range var
			const intoVar = op.intoVar as string | null
			// stash for select lowering
			;(op as Record<string, unknown>).__scope = [...scope]
			;(op as Record<string, unknown>).__keyLambda = keyLambda
			current = { __groupPending: true, current, keyLambda, elemFrag, scope: [...scope] }
			if (intoVar) scope = [intoVar]
			continue
		}
		if (type === 'selectInto') {
			// `select <expr> into <g>`: project then reset scope to <g>
			const exprFrag = applyLets(
				inlinePlaceholders(op.expr as string, values, clauseIndex, 'select'),
				activeLets
			)
			checkIdents(exprFrag, new Set(scope), activeLets, new Set(), clauseIndex, 'select')
			current = applySelect(current, exprFrag, scope, activeLets, clauseIndex, text, ops, op)
			scope = [op.intoVar as string]
			continue
		}
		if (type === 'select') {
			const groupOp = findPendingGroup(ops, op)
			if (groupOp) {
				current = applyGroupSelect(current, groupOp, op, values, activeLets, scope)
				scope = ['__grouprow']
				continue
			}
			const exprFrag = applyLets(
				inlinePlaceholders(text, values, clauseIndex, 'select'),
				activeLets
			)
			current = applySelect(current, exprFrag, scope, activeLets, clauseIndex, 'select', ops, op)
			scope = ['__result']
			continue
		}
		fail(clauseIndex, kind, text, `unsupported clause`)
	}
	return current
}

function baseForProvider(
	base: unknown,
	ops: Record<string, unknown>[],
	values: unknown[]
): unknown {
	const b = ops.find((o) => o.type === 'base')
	if (!b) return base
	const v = values[(b as Record<string, unknown>).srcIdx as number]
	return v ?? base
}

function opsAfterUse(
	ops: Record<string, unknown>[],
	cur: Record<string, unknown>,
	outerVar: string
): boolean {
	const idx = ops.indexOf(cur)
	for (let i = idx + 1; i < ops.length; i++) {
		const o = ops[i]
		const t = (o.text as string) ?? ''
		const masked = maskStrings(t)
		let hit = false
		for (let p = 0; p + outerVar.length <= t.length; p++) {
			if (
				t.startsWith(outerVar, p) &&
				(p === 0 || !/[A-Za-z0-9_]/.test(t[p - 1])) &&
				(p + outerVar.length >= t.length || !/[A-Za-z0-9_]/.test(t[p + outerVar.length]))
			) {
				if (masked[p] !== ' ') {
					hit = true
					break
				}
			}
		}
		if (hit) return true
	}
	return false
}

function describeValue(v: unknown): string {
	if (v === null) return 'null'
	if (Array.isArray(v)) return `Array(${(v as unknown[]).length})`
	return typeof v
}

function isQuerySource(v: unknown): boolean {
	if (v === null || typeof v !== 'object') return false
	const r = v as Record<string, unknown>
	return (
		typeof r.where === 'function' &&
		typeof r.select === 'function' &&
		typeof r.toArray === 'function'
	)
}

function fromRows(rows: unknown[]): unknown {
	return coreFrom(rows)
}

function callWhere(current: unknown, lambda: unknown, clauseIndex: number, text: string): unknown {
	try {
		return (current as Record<string, (...a: unknown[]) => unknown>).where(lambda as never)
	} catch (e) {
		throw wrapParseError(e, clauseIndex, 'where', text)
	}
}

function callSelect(current: unknown, lambda: unknown, clauseIndex: number, text: string): unknown {
	// group-pending marker passes through selectMany tuples etc.
	if ((current as Record<string, unknown>)?.__groupPending) {
		throw new LqSyntaxError(
			clauseIndex,
			'select',
			text,
			`lq: clause ${clauseIndex} (select) internal group state leaked — this is a provider bug`
		)
	}
	try {
		return (current as Record<string, (...a: unknown[]) => unknown>).select(lambda as never)
	} catch (e) {
		throw wrapParseError(e, clauseIndex, 'select', text)
	}
}

function callSelectMany(
	current: unknown,
	lambda: unknown,
	clauseIndex: number,
	text: string
): unknown {
	try {
		return (current as Record<string, (...a: unknown[]) => unknown>).selectMany(lambda as never)
	} catch (e) {
		throw wrapParseError(e, clauseIndex, 'from', text)
	}
}

function callJoin(
	current: unknown,
	innerVal: unknown,
	ok: unknown,
	ik: unknown,
	mode: string,
	clauseIndex: number,
	text: string
): unknown {
	const realInner = normalizeJoinInner(innerVal, clauseIndex, text)
	try {
		// join result selector is fused later at `select` (single-statement SQL).
		// stash keys + inner for the select step; keep `current` chainable.
		const stashed = { __joinPending: { current, realInner, ok, ik, mode } }
		return stashed
	} catch (e) {
		throw wrapParseError(e, clauseIndex, 'join', text)
	}
}

function callGroupJoin(
	current: unknown,
	innerVal: unknown,
	ok: unknown,
	ik: unknown,
	clauseIndex: number,
	text: string
): unknown {
	const realInner = normalizeJoinInner(innerVal, clauseIndex, text)
	const stashed = { __groupJoinPending: { current, realInner, ok, ik } }
	return stashed
}

function normalizeJoinInner(innerVal: unknown, clauseIndex: number, text: string): unknown {
	if (typeof innerVal === 'string') return innerVal
	if (Array.isArray(innerVal)) return innerVal
	if (isQuerySource(innerVal)) return innerVal
	fail(
		clauseIndex,
		'join',
		text,
		`join source must be Input[] | table-name | QuerySource (got ${describeValue(innerVal)})`
	)
	throw new Error('unreachable')
}

function makeScopedLambda(param: string, frag: string): (...args: never[]) => unknown {
	return makeLambda([param], frag)
}

function findPendingGroup(
	ops: Record<string, unknown>[],
	selectOp: Record<string, unknown>
): Record<string, unknown> | null {
	const idx = ops.indexOf(selectOp)
	for (let i = idx - 1; i >= 0; i--) {
		if (ops[i].type === 'group' && !(ops[i] as Record<string, unknown>).__consumed)
			return ops[i] as Record<string, unknown>
		if (ops[i].type === 'select' || ops[i].type === 'selectInto') break
	}
	return null
}

function applySelect(
	current: unknown,
	exprFragRaw: string,
	scope: string[],
	_lets: Map<string, string>,
	clauseIndex: number,
	text: string,
	ops: Record<string, unknown>[],
	_selectOp: Record<string, unknown>
): unknown {
	const exprFrag = exprFragRaw.trim()
	// join-pending fusion: `join ... select <expr>` becomes one join call
	const joinPending =
		((current as Record<string, unknown>)?.__joinPending as unknown as
			| { current: unknown; realInner: unknown; ok: unknown; ik: unknown; mode: string }
			| undefined) ?? null
	// groupJoin-pending fusion
	const gjPending = (current as Record<string, unknown>)?.__groupJoinPending
		? (
				current as {
					__groupJoinPending: { current: unknown; realInner: unknown; ok: unknown; ik: unknown }
				}
			).__groupJoinPending
		: null
	if (gjPending) {
		const joinOp = [...ops].reverse().find((o) => (o as Record<string, unknown>).__groupJoinGroup)
		const groupVar = ((joinOp as Record<string, unknown> | undefined)?.intoVar as string) ?? 'g'
		const outerVar =
			((joinOp as Record<string, unknown> | undefined)?.__groupJoinOuter as string) ?? scope[0]
		const innerVar =
			((joinOp as Record<string, unknown> | undefined)?.__groupJoinInner as string) ?? 'i'
		const rewritten = rewriteFragment(exprFrag, scope, {
			__outer: outerVar,
			__group: groupVar,
			__inner: innerVar,
		})
		checkIdents(
			rewritten,
			new Set([outerVar, groupVar]),
			new Map(),
			new Set(),
			clauseIndex,
			'select'
		)
		const selSrc = `(${outerVar}, ${groupVar}) => (${rewritten})`
		let selector: unknown
		try {
			// eslint-disable-next-line @typescript-eslint/no-implied-eval
			selector = new Function(`return (${selSrc});`)()
			parseGroupJoinResult(selector as (o: unknown, g: unknown) => unknown)
		} catch (e) {
			throw wrapParseError(e, clauseIndex, 'select', text)
		}
		try {
			return (gjPending.current as Record<string, (...a: unknown[]) => unknown>).groupJoin(
				gjPending.realInner as never,
				gjPending.ok as never,
				gjPending.ik as never,
				selector as never
			)
		} catch (e) {
			throw wrapParseError(e, clauseIndex, 'select', text)
		}
	}
	if (joinPending) {
		const jp = joinPending as unknown as {
			current: unknown
			realInner: unknown
			ok: unknown
			ik: unknown
			mode: string
		}
		const joinOp = [...ops].reverse().find((o) => (o as Record<string, unknown>).__joinOuter)
		const outerVar =
			((joinOp as Record<string, unknown> | undefined)?.__joinOuter as string) ?? scope[0]
		const innerVar = ((joinOp as Record<string, unknown> | undefined)?.__joinInner as string) ?? 'i'
		const rewritten = rewriteFragment(exprFrag, scope, { __outer: outerVar, __inner: innerVar })
		checkIdents(
			rewritten,
			new Set([outerVar, innerVar]),
			new Map(),
			new Set(),
			clauseIndex,
			'select'
		)
		// bare range var after join has no single-row shape — reject explicitly
		if (rewritten.trim() === outerVar || rewritten.trim() === innerVar) {
			fail(
				clauseIndex,
				'select',
				text,
				`bare range variable '${rewritten.trim()}' after join has no single-row shape — project an object or scalar (e.g. select { ... })`
			)
		}
		const isObjLiteral = rewritten.trim().startsWith('{')
		const selSrc = isObjLiteral
			? `(${outerVar}, ${innerVar}) => (${rewritten})`
			: `(${outerVar}, ${innerVar}) => ({ __result: (${rewritten}) })`
		let selector: unknown
		try {
			// eslint-disable-next-line @typescript-eslint/no-implied-eval
			selector = new Function(`return (${selSrc});`)()
			parseJoinResult(selector as (o: unknown, i: unknown) => unknown)
		} catch (e) {
			throw wrapParseError(e, clauseIndex, 'select', text)
		}
		let joined: unknown
		try {
			joined = (jp.current as Record<string, (...a: unknown[]) => unknown>).join(
				jp.realInner as never,
				jp.ok as never,
				jp.ik as never,
				selector as never,
				jp.mode as never
			)
		} catch (e) {
			throw wrapParseError(e, clauseIndex, 'select', text)
		}
		if (isObjLiteral) return joined
		// unwrap __result wrapper
		const unwrap = makeLambda(['r'], `r.__result`)
		try {
			parseScalarLambda(unwrap as (item: never) => unknown)
		} catch (e) {
			throw wrapParseError(e, clauseIndex, 'select', text)
		}
		return callSelect(joined, unwrap, clauseIndex, text)
	}
	// bare range variable: identity select — no-op (keeps chain lazy, no parse needed)
	if (isBareRangeRef(exprFrag, new Set(scope))) {
		return current
	}
	// tuple-carry unwrap: scope __pair with {__outer, <inner>} shape
	if (scope[0] === '__pair') {
		const rewritten = rewriteFragment(exprFrag, ['__pair'], {})
		checkIdents(rewritten, new Set(['__pair']), new Map(), new Set(), clauseIndex, 'select')
		const lambda = makeLambda(['__pair'], rewritten)
		try {
			parseScalarLambda(lambda as (item: never) => unknown)
			parseObject(lambda as (item: never) => unknown)
		} catch {
			/* scalar-or-object checked below by provider call */
		}
		try {
			return callSelect(current, lambda, clauseIndex, text)
		} catch (e) {
			throw wrapParseError(e, clauseIndex, 'select', text)
		}
	}
	// normal single-var select
	const rewritten = rewriteFragment(exprFrag, scope, {})
	checkIdents(rewritten, new Set([scope[0]]), new Map(), new Set(), clauseIndex, 'select')
	if (isBareRangeRef(rewritten, new Set([scope[0]]))) return current
	const lambda = makeLambda([scope[0]], rewritten)
	// validate: object literal → parseObject, else scalar
	const trimmedFrag = rewritten.trim()
	if (trimmedFrag.startsWith('{')) {
		try {
			parseObject(lambda as (item: never) => Record<string, unknown>)
		} catch (e) {
			throw wrapParseError(e, clauseIndex, 'select', text)
		}
	} else {
		try {
			parseScalarLambda(lambda as (item: never) => unknown)
		} catch (e) {
			throw wrapParseError(e, clauseIndex, 'select', text)
		}
	}
	try {
		return callSelect(current, lambda, clauseIndex, text)
	} catch (e) {
		throw wrapParseError(e, clauseIndex, 'select', text)
	}
}

function applyGroupSelect(
	current: unknown,
	groupOp: Record<string, unknown>,
	selectOp: Record<string, unknown>,
	values: unknown[],
	lets: Map<string, string>,
	_scope: string[]
): unknown {
	const clauseIndex = selectOp.clauseIndex as number
	const text = selectOp.text as string
	const pending = (
		current as {
			__groupPending: boolean
			current: unknown
			keyLambda: unknown
			elemFrag: string
			scope: string[]
		}
	).__groupPending
		? (current as { current: unknown; keyLambda: unknown; elemFrag: string; scope: string[] })
		: null
	if (!pending) throw wrapParseError(new Error('group state missing'), clauseIndex, 'select', text)
	const gscope = pending.scope
	const keyLambda = pending.keyLambda
	// The `into g` var (or the pre-group range var for terminal groups) addresses
	// the group: `g.key` → `key`, `g.count()` → `items.count()` (see rewriteGroupFragment).
	const intoVar = (groupOp as Record<string, unknown>).intoVar as string | null | undefined
	const groupAlias = typeof intoVar === 'string' && intoVar !== '' ? intoVar : gscope[0]
	const rawFrag0 = applyLets(inlinePlaceholders(text, values, clauseIndex, 'select'), lets)
	const rewritten = rewriteGroupFragment(rawFrag0, groupAlias)
	checkIdents(rewritten, new Set(['key', 'items']), new Map(), new Set(), clauseIndex, 'select')
	const selSrc = `(key, items) => (${rewritten})`
	let selector: unknown
	try {
		// eslint-disable-next-line @typescript-eslint/no-implied-eval
		selector = new Function(`return (${selSrc});`)()
		parseGroupResult(selector as (k: unknown, items: unknown) => unknown)
	} catch (e) {
		throw wrapParseError(e, clauseIndex, 'select', text)
	}
	;(groupOp as Record<string, unknown>).__consumed = true
	try {
		return (pending.current as Record<string, (...a: unknown[]) => unknown>).groupBy(
			keyLambda as never,
			selector as never
		)
	} catch (e) {
		throw wrapParseError(e, clauseIndex, 'select', text)
	}
}

function rewriteGroupFragment(frag: string, alias: string): string {
	// `g.count()` / `g.sum(...)` → `items.count()` etc.; `g.key` → `key`; `g.<col>` → `items`?? keep `key` only for .key
	let out = frag
	const masked = (): string => maskStrings(out)
	const replaceMember = (obj: string, propMap: (prop: string) => string | null): void => {
		const m = masked()
		let res = ''
		for (let i = 0; i < out.length; i++) {
			if (
				out.startsWith(obj, i) &&
				(i === 0 || !/[A-Za-z0-9_]/.test(out[i - 1])) &&
				out[i + obj.length] === '.' &&
				m[i] !== ' '
			) {
				let j = i + obj.length + 1
				let prop = ''
				while (j < out.length && /[A-Za-z0-9_]/.test(out[j])) {
					prop += out[j]
					j++
				}
				const mapped = propMap(prop)
				if (mapped !== null) {
					res += mapped
					i = j - 1
					continue
				}
			}
			res += out[i]
		}
		out = res
	}
	replaceMember(alias, (prop) => {
		if (prop === 'key') return 'key'
		return `items.${prop}`
	})
	// bare `key` stays; bare alias (group row) has no shape — leave for checkIdents to reject
	return out
}

function rewriteFragment(frag: string, scope: string[], mapping: Record<string, string>): string {
	const out = frag
	// tuple-carry: `outerVar.` → `__pair.__outer.`, `innerVar.` → `__pair.<inner>.` when scope is __pair
	if (scope[0] === '__pair') {
		// mapping carried via op extras would be needed; generic: `x.` → `__pair.x.`? handled by caller lambdas.
		return out
	}
	// join scope: `__join` means later fragments reference outer/inner vars → `__pair`-like `r.__outer`? For v1 no join; v2 single select fused so no post-join fragments except select (fused). Keep identity.
	for (const [from, to] of Object.entries(mapping)) {
		if (from === '__outer' || from === '__inner' || from === '__group') continue
		void from
		void to
	}
	// explicit outer/inner rename mapping: replace `outerVar.` with mapped name when present
	if (mapping.__outer || mapping.__inner || mapping.__group) {
		const pairs: [string, string][] = []
		// scope vars are the *use-site* names; mapping gives canonical lambda param names.
		// callers pass rewritten already; nothing to do.
		void pairs
	}
	// generic member-prefix rewrite for fused join/group selects is done by callers via selSrc params; here handle `outerVar.` → `outerVar.` identity (no-op).
	return out
}

function wrapParseError(
	e: unknown,
	clauseIndex: number,
	kind: string,
	fragment: string
): LqSyntaxError {
	if (e instanceof LqSyntaxError) return e
	const msg = (e as Error)?.message ?? String(e)
	if (/free identifier|Unsupported free identifier/i.test(msg)) {
		const m = msg.match(/'(\w+)'/)
		return new LqSyntaxError(
			clauseIndex,
			kind,
			fragment,
			`lq: clause ${clauseIndex} (${kind}) unknown range variable '${m?.[1] ?? '?'}' — ${msg}: \`${fragment.trim()}\``
		)
	}
	return new LqSyntaxError(
		clauseIndex,
		kind,
		fragment,
		`lq: clause ${clauseIndex} (${kind}) ${msg}: \`${fragment.trim()}\``
	)
}
