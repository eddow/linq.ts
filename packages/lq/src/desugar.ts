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
	assertNoDuplicateOutputKeys,
	isBareRangeRef,
	LqSyntaxError,
	matchDefaultIfEmpty,
	normalizeSelectFragment,
	parseLqBody,
	sourcePlaceholderIndex,
	splitFromFragment,
	splitGroupFragment,
	splitJoinFragment,
	splitLetFragment,
	splitOrderbyKeys,
} from './parser'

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
			`unknown range variable '${name}' (visible: ${[...rangeVars].join(', ') || '(none)'}) — check the spelling (join/group/let/second-from/into introduce new range variables)`
		)
	}
	try {
		parse(`(function(){ return (${fragment}); })`, { ecmaVersion: 2020 })
	} catch (e) {
		fail(clauseIndex, kind, fragment, `expression does not parse (${(e as Error).message})`)
	}
}

function applyLets(fragment: string, lets: ReadonlyMap<string, string>): string {
	if (lets.size === 0) return fragment
	// AST-safe: skip non-computed Property keys (`{ k: ... }` with `let k`)
	// and non-computed member properties (`u.age` with `let age`), mirroring
	// collectIdents. Falls back to the fragment unchanged when unparseable
	// (the expression check reports it later).
	try {
		const ast = parse(`(${fragment})`, { ecmaVersion: 2020 })
		type Edit = { start: number; end: number; text: string }
		const edits: Edit[] = []
		const walk = (node: unknown, parent: unknown): void => {
			if (node === null || typeof node !== 'object') return
			const n = node as Record<string, unknown>
			if (n.type === 'Identifier' && typeof n.name === 'string' && lets.has(n.name as string)) {
				const p = parent as Record<string, unknown> | null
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
				if (!isMemberProp && !isObjKey) {
					const id = n as unknown as { start: number; end: number }
					edits.push({ start: id.start, end: id.end, text: `(${lets.get(n.name as string)})` })
				}
			}
			for (const v of Object.values(n)) {
				if (Array.isArray(v)) {
					for (const x of v) walk(x, node)
				} else if (v !== null && typeof v === 'object') walk(v, node)
			}
		}
		walk(ast, null)
		if (edits.length === 0) return fragment
		edits.sort((a, b) => b.start - a.start)
		let out = fragment
		for (const e of edits) {
			out = out.slice(0, e.start - 1) + e.text + out.slice(e.end - 1)
		}
		return out
	} catch {
		return fragment
	}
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

/**
 * Range variables visible to a select projection: the live range vars plus,
 * for a pending `join … into g`, the stashed outer alias and group alias
 * (C# keeps BOTH live until `select`; the `groupJoin` path fuses them at the
 * terminal select).
 */
function visibleSelectVars(
	rangeVars: ReadonlySet<string>,
	pendingJoins: ReadonlyArray<{ outerVar: string; intoVar: string | null }>
): Set<string> {
	const out = new Set(rangeVars)
	const last = pendingJoins[pendingJoins.length - 1]
	if (last?.intoVar) {
		out.add(last.outerVar)
		out.add(last.intoVar)
	}
	return out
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
	| { type: 'select'; selectFrag: string }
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

export function desugar<Output>(body: string, values: unknown[]): DesugarPlan<Output> {
	const parsed = parseLqBody(body, values.length)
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
	let chainJoinCount = 0
	let lastGroupOp: Op | null = null
	// Non-terminal `join` leaves scope as __join: later join/group clauses would
	// need join-fusion the runtime never implements — fail fast instead.
	let joinPending = false
	/**
	 * `group <elem> by <key> into g`: <elem>/<key> fragments address the
	 * pre-group scope; post-`into` key-only filters push down onto them.
	 */
	let groupIntoKey: { elem: string; key: string; scopeVar: string } | null = null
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
				// A `from` following where/orderby/select/group/join is a
				// subquery fragment (`where u.age > from x in ...`), not a
				// second source: the parser split the inner `from` into a
				// clause. Genuine second-`from` only follows from/selectMany.
				const prevType = ops.length > 0 ? (ops[ops.length - 1].type as string) : 'start'
				if (
					['where', 'orderby', 'select', 'group', 'join', 'groupJoin', 'leftJoin'].includes(
						prevType
					)
				)
					fail(
						index,
						kind,
						text,
						'subqueries (`from … select` inside an expression) are not supported — materialize with toArray() first, then query the rows'
					)
				if (fromCount > 2)
					fail(
						index,
						kind,
						text,
						'a third `from` is not supported — chain `.selectMany()` in method syntax instead'
					)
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
				if (selParts.rangeVar === mm[1] || rangeVars.has(selParts.rangeVar))
					fail(
						index,
						kind,
						text,
						`from variable '${selParts.rangeVar}' shadows a range variable — rename it`
					)
				if (lets.size > 0)
					fail(
						index,
						kind,
						text,
						'`let` before a second `from` is not supported — inline the `let` first, or materialize with toArray()'
					)
				if (joinPending)
					fail(
						index,
						kind,
						text,
						'`from` after a non-terminal `join` is not supported — project with `select` first'
					)
				if (groupIntoKey !== null)
					fail(
						index,
						kind,
						text,
						'`from` after `group ... into` is not supported — project with `select` first'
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
			if (selectSeen) fail(index, kind, text, 'no clause may follow the terminal `select`')
			const s = splitLetFragment(frag)
			if (!s) fail(index, kind, text, 'expected `let <name> = <expr>`')
			if (rangeVars.has(s.name))
				fail(index, kind, text, `let name '${s.name}' shadows a range variable`)
			noMarkers(s.expr, index, kind)
			checkIdents(applyLets(s.expr, lets), rangeVars, lets, new Set(), index, kind)
			if (groupIntoKey !== null) {
				const usesGroup = [...rangeVars].some(
					(v) => v !== s.name && mentionsIdent(applyLets(s.expr, lets), v)
				)
				if (usesGroup)
					fail(
						index,
						kind,
						text,
						'`let` may not reference a `group ... into` continuation — project with `select` first'
					)
			}
			lets.set(s.name, `(${applyLets(s.expr, lets)})`)
			ops.push({ type: 'let', clauseIndex: index, text, name: s.name })
			continue
		}
		if (kind === 'where') {
			if (selectSeen) fail(index, kind, text, 'no clause may follow the terminal `select`')
			if (/\bfrom\b/.test(maskStrings(frag)))
				fail(
					index,
					kind,
					text,
					'subqueries (`from … select` inside an expression) are not supported — materialize with toArray() first'
				)
			ops.push({ type: 'where', clauseIndex: index, text })
			continue
		}
		if (kind === 'orderby') {
			if (selectSeen) fail(index, kind, text, 'no clause may follow the terminal `select`')
			if (lastGroupOp !== null)
				fail(
					index,
					kind,
					text,
					'`orderby` after `group` is not supported — order before the `group`, or project then order'
				)
			if (joinPending)
				fail(
					index,
					kind,
					text,
					'`orderby` between `join` and its `select` is not supported — project with `select` first'
				)
			const keys = splitOrderbyKeys(frag)
			if (keys.length === 0 || keys.some((k) => !k.key))
				fail(index, kind, text, 'expected `orderby <key> [ascending|descending] (, ...)`')
			ops.push({ type: 'orderby', clauseIndex: index, text, keys })
			continue
		}
		if (kind === 'join') {
			if (selectSeen) fail(index, kind, text, 'no clause may follow the terminal `select`')
			chainJoinCount++
			if (chainJoinCount > 1)
				fail(
					index,
					kind,
					text,
					'chained `join` over two prior range variables is not supported — chain `.join()` in method syntax'
				)
			if (joinPending)
				fail(
					index,
					kind,
					text,
					'chained `join` before the pending `join` selects is not supported — project with `select` first'
				)
			if (groupIntoKey !== null)
				fail(
					index,
					kind,
					text,
					'`join` after `group ... into` is not supported — project with `select` first'
				)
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
			// Stash the outer scope var on the op: the executor's groupJoin
			// keeps `current` on the outer source until the terminal select.
			if (s.intoVar) (ops[ops.length - 1] as Record<string, unknown>).__outerVar = [...rangeVars][0]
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
				// `join … into g` does NOT consume the outer scope: C# keeps
				// the outer range variable visible until `select` (the group
				// rides `into g`). Track the alias so `where` between
				// `into` and `select` can tell outer refs from group refs.
			} else {
				rangeVars.add(s.rangeVar)
				joinPending = true
			}
			continue
		}
		if (kind === 'group') {
			if (selectSeen)
				fail(
					index,
					kind,
					text,
					'`select` before `group` is not supported — project after the `group` (e.g. `group u by u.dept into g select ...`), or chain `.groupBy()` in method syntax'
				)
			if (joinPending)
				fail(
					index,
					kind,
					text,
					'`group` after a non-terminal `join` is not supported — project with `select` first'
				)
			const s = splitGroupFragment(frag)
			if (!s) fail(index, kind, text, 'expected `group <elem> by <key> [into <g>]`')
			if (/\bfrom\b/.test(maskStrings(s.element)) || /\bfrom\b/.test(maskStrings(s.key)))
				fail(
					index,
					kind,
					text,
					'subqueries (`from … select` inside an expression) are not supported — materialize with toArray() first'
				)
			ops.push({
				type: 'group',
				clauseIndex: index,
				text,
				element: s.element,
				key: s.key,
				intoVar: s.intoVar,
				scopeVar: [...rangeVars][0] ?? null,
			})
			if (s.intoVar) {
				const cur = ops[ops.length - 1] as Record<string, unknown>
				// Post-`into` key-only filters push down onto these (see executeOps).
				groupIntoKey = {
					elem: s.element,
					key: s.key,
					scopeVar: (cur.scopeVar as string) ?? s.intoVar,
				}
				rangeVars.clear()
				rangeVars.add(s.intoVar)
				lastGroupOp = null
			} else {
				selectSeen = true
				lastGroupOp = ops[ops.length - 1] as unknown as Op
			}
			continue
		}
		if (kind === 'select') {
			if (selectSeen)
				fail(
					index,
					kind,
					text,
					'only one terminal `select` is allowed (use `into` continuations for follow-up queries)'
				)
			const intoSplit = splitTopLevelIntoSelect(frag)
			if (intoSplit) {
				selectSeen = false
				if (/\bfrom\b/.test(maskStrings(intoSplit[0])))
					fail(
						index,
						kind,
						text,
						'subqueries (`from … select` inside an expression) are not supported — materialize with toArray() first'
					)
				// `selectInto` projections normalize receiver form the same way
				// (the receiver still denotes a visible range variable here).
				const normalizedExpr = normalizeSelectFragment(
					intoSplit[0].trim(),
					visibleSelectVars(rangeVars, pendingJoins),
					index,
					kind,
					text
				)
				assertNoDuplicateOutputKeys(normalizedExpr, index, kind, text)
				ops.push({
					type: 'selectInto',
					clauseIndex: index,
					text,
					expr: normalizedExpr,
					intoVar: intoSplit[1].trim(),
				})
				if (
					!/^[A-Za-z_][A-Za-z0-9_]*$/.test(
						(ops[ops.length - 1] as Record<string, unknown>).intoVar as string
					)
				)
					fail(index, kind, text, 'expected `select <expr> into <g>`')
				const intoVar = (ops[ops.length - 1] as Record<string, unknown>).intoVar as string
				rangeVars.clear()
				rangeVars.add(intoVar)
				lastGroupOp = null
				// selectInto continuations fall back to the runtime tag in
				// compile mode (rewritten pushdown shapes) — see
				// analyzeStructureInner; validation still passes here.
			} else {
				selectSeen = true
				if (joinPending) joinPending = false
				lastGroupOp = null
				// Receiver shorthand normalizes BEFORE let rewrites reach the
				// fragment, so bare `id` binds to `u.id` even when a let named
				// `id` exists (per spec, the projected `id` reads `u.id`).
				const normalized = normalizeSelectFragment(
					frag,
					visibleSelectVars(rangeVars, pendingJoins),
					index,
					kind,
					text
				)
				assertNoDuplicateOutputKeys(normalized, index, kind, text)
				ops.push({ type: 'select', clauseIndex: index, text, selectFrag: normalized })
			}
			continue
		}
		fail(index, kind, text, `unsupported clause`)
	}
	const lastOp = ops[ops.length - 1] as unknown as
		| { type: string; intoVar?: string | null; clauseIndex: number }
		| undefined
	if (lastOp?.type === 'group' && !lastOp.intoVar) {
		const text = clauses[clauses.length - 1].text
		fail(
			clauses[clauses.length - 1].index,
			clauses[clauses.length - 1].kind,
			text,
			'a terminal `group … by …` with no `select`/`into` is illegal in C# — add a terminal `select` (e.g. `group u by u.dept into g select { dept: g.key, n: g.count() }`)'
		)
	}
	if (!ops.some((o) => o.type === 'select' || o.type === 'selectInto')) {
		fail(
			clauses[clauses.length - 1].index,
			clauses[clauses.length - 1].kind,
			clauses[clauses.length - 1].text,
			'a query must end with `select` (continuations end with a terminal `select` too)'
		)
	}
	return {
		clauseCount: clauses.length,
		run() {
			const baseOp = ops.find((o) => o.type === 'base') as unknown as { srcIdx: number } | undefined
			const base = baseOp ? values[baseOp.srcIdx] : undefined
			return executeOps(base, ops, values, lets) as QuerySource<Output>
		},
	}
}

/**
 * Provider-free, value-free structural analysis shared by validation and
 * compile emission. Runs the SAME clause splitter/sequence checks as
 * `desugar` over the full clause set: single or carried second `from`,
 * repeatable `where`, one `orderby`, `let`, `join`/`group`, continuations,
 * and terminal `select`. Returns null for anything outside that slice
 * (member-path or placeholder sources beyond the base, unsupported shapes)
 * so compile mode can fall back to the runtime tag.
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
 * Full structural analysis. Mirrors the `desugar` validation pass
 * clause-for-clause (same splitters, same order/scope rules), minus value
 * binding: no `in ${...}` arity checks, no expression evaluation. Anything
 * it accepts, `desugar` also accepts — the plugin double-checks by running
 * `desugar` with stub values, so emission never diverges from runtime.
 */
function analyzeStructureInner(body: string, valuesLength: number): LqAnalysis | null {
	const parsed = parseLqBody(body, valuesLength)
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
	/** selectInto/groupInto seen with a later clause pending: compile falls back (runtime tag). */
	let deferredInto = false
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
			// `where` after any `into` continuation is runtime-only (alias
			// lowering / key-pushdown): fall back to the runtime tag.
			// `where` before the `into` still compiles (deferredInto false).
			if (deferredInto) return null
			ops.push({ type: 'where' })
			continue
		}
		if (kind === 'join') {
			if (selectSeen) return null
			// `join` after an `into` continuation: the executor rebases keys
			// through the into-expression — runtime-only, so fall back.
			if (deferredInto) return null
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
				deferredInto = true
			} else {
				selectSeen = true
			}
			continue
		}
		if (kind === 'orderby') {
			if (selectSeen || ops.some((o) => o.type === 'orderby' || o.type === 'select')) return null
			// `orderby` after an `into` continuation keeps runtime-only
			// ordering semantics (alias/aggregate lowering): fall back.
			if (deferredInto) return null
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
				const normalizedExpr = normalizeSelectFragment(
					expr,
					new Set([...rangeVars, ...pendingJoins.flatMap((j) => [j.outerVar, j.intoVar])]),
					index,
					kind,
					text
				)
				try {
					assertNoDuplicateOutputKeys(normalizedExpr, index, kind, text)
				} catch {
					return null
				}
				if (
					!/^[A-Za-z_][A-Za-z0-9_]*$/.test(intoVar) ||
					!parseable(expandLets(normalizedExpr, lets))
				)
					return null
				selectSeen = false
				ops.push({ type: 'selectInto', expr: normalizedExpr, intoVar })
				rangeVars.clear()
				rangeVars.add(intoVar)
				deferredInto = true
			} else {
				let normalized: string
				try {
					normalized = normalizeSelectFragment(
						frag,
						new Set([...rangeVars, ...pendingJoins.flatMap((j) => [j.outerVar, j.intoVar])]),
						index,
						kind,
						text
					)
					assertNoDuplicateOutputKeys(normalized, index, kind, text)
				} catch {
					return null
				}
				if (!parseable(expandLets(normalized, lets))) return null
				selectSeen = true
				ops.push({ type: 'select', selectFrag: normalized })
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
	const map = new Map<string, string>(Object.entries(lets))
	return applyLets(fragment, map)
}

function wordChar(ch: string): boolean {
	return /[A-Za-z0-9_]/.test(ch)
}

/** Word-boundary identifier hit outside string literals. */
function mentionsIdent(frag: string, name: string): boolean {
	const masked = maskStrings(frag)
	for (let p = 0; p + name.length <= frag.length; p++) {
		if (
			frag.startsWith(name, p) &&
			(p === 0 || !wordChar(frag[p - 1])) &&
			(p + name.length >= frag.length || !wordChar(frag[p + name.length]))
		) {
			if (masked[p] !== ' ') return true
		}
	}
	return false
}

/** Replace bare `name` with `(replacement)` ( AST-safe: member uses untouched). */
function rewriteBareIdent(frag: string, name: string, replacement: string): string {
	try {
		const ast = parse(`(${frag})`, { ecmaVersion: 2020 })
		type Edit = { start: number; end: number; text: string }
		const edits: Edit[] = []
		const walk = (node: unknown, parent: unknown): void => {
			if (node === null || typeof node !== 'object') return
			const n = node as Record<string, unknown>
			if (n.type === 'Identifier' && (n.name as string) === name) {
				const p = parent as Record<string, unknown> | null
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
				if (!isMemberProp && !isObjKey) {
					const id = n as unknown as { start: number; end: number }
					edits.push({ start: id.start, end: id.end, text: `(${replacement})` })
				}
			}
			for (const v of Object.values(n)) {
				if (Array.isArray(v)) {
					for (const x of v) walk(x, node)
				} else if (v !== null && typeof v === 'object') walk(v, node)
			}
		}
		walk(ast, null)
		if (edits.length === 0) return frag
		edits.sort((a, b) => b.start - a.start)
		let out = frag
		for (const e of edits) {
			out = out.slice(0, e.start - 1) + e.text + out.slice(e.end - 1)
		}
		return out
	} catch {
		return frag
	}
}

/** Replace `obj.<prop>` prefixes with `newObj.<prop>` (string-safe). */
function rewriteMemberPrefix(frag: string, name: string, newObj: string): string {
	try {
		const ast = parse(`(${frag})`, { ecmaVersion: 2020 })
		type Edit = { start: number; end: number; text: string }
		const edits: Edit[] = []
		const walk = (node: unknown): void => {
			if (node === null || typeof node !== 'object') return
			const n = node as Record<string, unknown>
			if (
				n.type === 'MemberExpression' &&
				(n as unknown as { computed?: boolean }).computed !== true &&
				(n.object as Record<string, unknown> | undefined)?.type === 'Identifier' &&
				((n.object as Record<string, unknown>).name as string) === name &&
				(n.property as Record<string, unknown> | undefined)?.type === 'Identifier'
			) {
				const obj = n.object as unknown as { start: number }
				edits.push({ start: obj.start, end: obj.start + name.length, text: newObj })
			}
			for (const v of Object.values(n)) {
				if (Array.isArray(v)) {
					for (const x of v) walk(x)
				} else if (v !== null && typeof v === 'object') walk(v)
			}
		}
		walk(ast)
		if (edits.length === 0) return frag
		// acorn offsets index into `(${frag})` — shift by -1.
		edits.sort((a, b) => b.start - a.start)
		let out = frag
		for (const e of edits) {
			out = out.slice(0, e.start - 1) + e.text + out.slice(e.end - 1)
		}
		return out
	} catch {
		// Unparseable fragments fail later with the expression error.
		return frag
	}
}

/**
 * Transparent-identifier carry: after `from o in c.orders` with later outer
 * refs, rows are `{ __outer, <inner> }`. Rewrite outer/inner member + bare
 * refs onto the `__pair` scope (Array-only; Knex rejects selectMany earlier).
 */
function rewritePairFragment(frag: string, outerVar: string, innerVar: string): string {
	let out = rewriteMemberPrefix(frag, outerVar, '__pair.__outer')
	out = rewriteMemberPrefix(out, innerVar, `__pair.${innerVar}`)
	out = rewriteBareIdent(out, outerVar, '__pair.__outer')
	out = rewriteBareIdent(out, innerVar, `__pair.${innerVar}`)
	return out
}

/**
 * Group-key pushdown: `g.key` → `(keyExpr)` for `where` after
 * `group ... into g` (AST-safe). Returns null when the fragment references
 * the group any other way (bare `g`, `g.count()`, …) — those need HAVING.
 */
function rewriteGroupKeyRef(frag: string, alias: string, keyExpr: string): string | null {
	try {
		const ast = parse(`(${frag})`, { ecmaVersion: 2020 })
		type Edit = { start: number; end: number; text: string }
		const edits: Edit[] = []
		let bad = false
		const walk = (node: unknown): void => {
			if (node === null || typeof node !== 'object' || bad) return
			const n = node as Record<string, unknown>
			if (n.type === 'Identifier' && (n.name as string) === alias) {
				bad = true
				return
			}
			if (
				n.type === 'MemberExpression' &&
				(n as unknown as { computed?: boolean }).computed !== true &&
				(n.object as Record<string, unknown> | undefined)?.type === 'Identifier' &&
				((n.object as Record<string, unknown>).name as string) === alias
			) {
				const prop =
					(n.property as Record<string, unknown> | undefined)?.type === 'Identifier'
						? ((n.property as Record<string, unknown>).name as string)
						: null
				if (prop !== 'key') {
					bad = true
					return
				}
				const m = n as unknown as { start: number; end: number }
				edits.push({ start: m.start, end: m.end, text: `(${keyExpr})` })
				return
			}
			for (const v of Object.values(n)) {
				if (Array.isArray(v)) {
					for (const x of v) walk(x)
				} else if (v !== null && typeof v === 'object') walk(v)
			}
		}
		walk(ast)
		if (bad) return null
		if (edits.length === 0) return frag
		edits.sort((a, b) => b.start - a.start)
		let out = frag
		for (const e of edits) {
			out = out.slice(0, e.start - 1) + e.text + out.slice(e.end - 1)
		}
		return out
	} catch {
		return frag
	}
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
	const parts: string[] = [
		`((__base) => ((__base !== null && typeof __base === 'object' && typeof __base.where === 'function' && typeof __base.select === 'function') ? __base : from(__base))`,
	]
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
	const clauses = parseLqBody(markedBody, exprs.length).clauses
	for (let k = 0; k < analysis.ops.length; k++) {
		const op = analysis.ops[k]
		const clauseText = op.type === 'select' ? op.selectFrag : clauses[k + 1].text.trim()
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
					`.groupBy((${pendingGroup.scopeVar}) => (${gk.keyFrag}), (key, entries) => (${rewritten}))`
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
	return `${parts.join('')})(${baseExpr})`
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

/** Rewrite `alias.key` → `key`, `alias.<agg>` → `entries.<agg>` for group selects. */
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
			res += prop === 'key' ? 'key' : `entries.${prop}`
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
	lets: Map<string, string>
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
					`source \${${srcIdx}} must be Entry[] | SubQuerySource | QuerySource (got ${describeValue(v)})`
				)
			}
			continue
		}
		if (type === 'let') continue
		if (type === 'where') {
			const rawFrag = inlinePlaceholders(text, values, clauseIndex, 'where')
			// groupInto continuation: key-only `where g.key …` pushes down to
			// the pre-group rows (WHERE, not HAVING). `current` is still the
			// pre-group source: the group op only stashes its lambdas.
			const groupOp = findGroupIntoOp(ops, op)
			if (groupOp) {
				const gk = groupOp.__groupInto as {
					elem: string
					key: string
					alias: string
					scopeVar: string
				}
				const expanded = applyLets(rawFrag, activeLets)
				const rewritten = rewriteGroupKeyRef(expanded, gk.alias, gk.key)
				if (rewritten === null)
					fail(
						clauseIndex,
						'where',
						text,
						'`where` after `group ... into` supports only the group key (e.g. where g.key > 0) — ' +
							'aggregates (g.count()) need HAVING: project with `select` first, or materialize with toArray()'
					)
				const pair = carriedPairFor(ops, op)
				const scoped = pair ? rewritePairFragment(rewritten, pair.outer, pair.inner) : rewritten
				checkIdents(
					scoped,
					new Set(pair ? ['__pair'] : [gk.scopeVar]),
					activeLets,
					new Set(),
					clauseIndex,
					'where'
				)
				const preLambda = makeLambda([pair ? '__pair' : gk.scopeVar], scoped)
				try {
					parsePredicate(preLambda as (entry: never) => boolean)
				} catch {
					try {
						parseScalarLambda(preLambda as (entry: never) => unknown)
					} catch (e) {
						throw wrapParseError(e, clauseIndex, 'where', text)
					}
				}
				current = callWhere(current, preLambda, clauseIndex, text)
				continue
			}
			// pair-carry: `c.name` → `__pair.__outer.name`, `o.total` → `__pair.o.total`.
			const pair = carriedPairFor(ops, op)
			// `join … into g` keeps BOTH the outer var and the group alias
			// live until `select` (C#). A `where` in between must reference
			// only the outer var (group filters need HAVING: project first).
			const joinIntoOuter = joinIntoOuterFor(ops, op)
			if (joinIntoOuter) {
				const fragOuter = applyLets(rawFrag, activeLets)
				const intoAlias = (ops[ops.indexOf(op) - 1] as Record<string, unknown>).intoVar as string
				checkIdents(
					fragOuter,
					new Set([joinIntoOuter, intoAlias]),
					activeLets,
					new Set(),
					clauseIndex,
					'where'
				)
				if (mentionsIdent(fragOuter, intoAlias))
					fail(
						clauseIndex,
						'where',
						text,
						'`where` between `join ... into` and `select` runs on the outer scope — ' +
							'filter the group after the `select` (project with `select` first, or materialize with toArray() first)'
					)
				const outerLambda = makeLambda([joinIntoOuter], fragOuter)
				try {
					parsePredicate(outerLambda as (entry: never) => boolean)
				} catch (e) {
					throw wrapParseError(e, clauseIndex, 'where', text)
				}
				// groupJoin stashes `current` as {__groupJoinPending}: unwrap
				// the outer source, filter it, re-stash for the terminal select.
				const stash = (current as Record<string, unknown>)?.__groupJoinPending as unknown as
					| { current: unknown; realInner: unknown; ok: unknown; ik: unknown }
					| undefined
				if (stash) {
					const filtered = callWhere(stash.current, outerLambda, clauseIndex, text)
					;(op as Record<string, unknown>).__groupJoinFiltered = filtered
					current = { __groupJoinPending: { ...stash, current: filtered } }
				} else {
					current = callWhere(current, outerLambda, clauseIndex, text)
				}
				continue
			}
			const frag = applyLets(
				pair ? rewritePairFragment(rawFrag, pair.outer, pair.inner) : rawFrag,
				activeLets
			)
			const fragScope = pair ? ['__pair'] : scope
			checkIdents(frag, new Set(fragScope), activeLets, new Set(), clauseIndex, 'where')
			const lambda = makeLambda(
				fragScope.slice(0, 1).length === 1 ? [fragScope[0]] : fragScope,
				frag
			)
			try {
				parsePredicate(lambda as (entry: never) => boolean)
			} catch {
				// Scalar-continuation `where a > 25` (bare range var): the
				// core scalar parser accepts single identifiers. Knex compiles
				// scalar projections as `... as value`, so a post-projection
				// bare-identifier WHERE would address a missing column.
				try {
					parseScalarLambda(lambda as (entry: never) => unknown)
				} catch (e) {
					throw wrapParseError(e, clauseIndex, 'where', text)
				}
				if (providerOf(current) === 'knex') {
					throw wrapParseError(
						new Error(
							'scalar `select ... into` continuations need the filter before the projection on Knex ' +
								'(scalar projections alias to `value`): write `where` before the `select ... into`, or materialize with toArray() first'
						),
						clauseIndex,
						'where',
						text
					)
				}
			}
			current = callWhere(current, lambda, clauseIndex, text)
			continue
		}
		if (type === 'orderby') {
			const keys = op.keys as { key: string; descending: boolean }[]
			const groupOp = findGroupIntoOp(ops, op)
			const scalarContinuation = selectIntoAlias(ops, op)
			if (groupOp ?? scalarContinuation) {
				// Non-goal (no HAVING/alias-order lowering): name the rewrite.
				fail(
					clauseIndex,
					'orderby',
					text,
					'`orderby` after `... into` is not supported — order before the `into`, ' +
						'or project with `select` then order, or materialize with toArray() first'
				)
			}
			const pair = carriedPairFor(ops, op)
			const pairScope = pair ? ['__pair'] : scope
			keys.forEach((k, ki) => {
				const rawFrag = inlinePlaceholders(k.key, values, clauseIndex, 'orderby')
				const frag = applyLets(
					pair ? rewritePairFragment(rawFrag, pair.outer, pair.inner) : rawFrag,
					activeLets
				)
				checkIdents(frag, new Set(pairScope), activeLets, new Set(), clauseIndex, 'orderby')
				const lambda = makeLambda([pairScope[0]], frag)
				try {
					parseScalarLambda(lambda as (entry: never) => unknown)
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
			const paired = laterUsesOuter || pairCarryUsesOuter(ops, op, rangeVar)
			const selLambda = makeLambda([scope[0]], `${scope[0]}.${member}`)
			try {
				parseScalarLambda(selLambda as (entry: never) => unknown)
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
			if (paired) {
				// transparent-identifier carry: flatten while keeping the outer
				// alive — `selectMany(c => c.orders.map(o => ({__outer: c, o})))`.
				// Array-only (Knex rejects second-`from` above): the Array
				// provider executes lambdas natively, so `.map` needs only a
				// syntax check, not the compilable-expression validation.
				const carrySrc = `(${scope[0]}.${member} ?? []).map((${rangeVar}) => ({ __outer: ${scope[0]}, ${rangeVar}: ${rangeVar} }))`
				try {
					parse(`(${scope[0]}) => (${carrySrc})`, { ecmaVersion: 2020 })
				} catch (e) {
					throw wrapParseError(e, clauseIndex, 'from', text)
				}
				const carrySel = makeLambda([scope[0]], carrySrc)
				current = callSelectMany(current, carrySel, clauseIndex, text)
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
			const rawOuter = inlinePlaceholders(op.outerKey as string, values, clauseIndex, 'join')
			const rawInner = inlinePlaceholders(op.innerKey as string, values, clauseIndex, 'join')
			const outerKeyFrag = applyLets(rawOuter, activeLets)
			const innerKeyFrag = applyLets(rawInner, activeLets)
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
				parseValue(okLambda as (entry: never) => unknown, 'outer')
			} catch (e) {
				throw wrapParseError(e, clauseIndex, 'join', text)
			}
			try {
				parseValue(ikLambda as (entry: never) => unknown, 'inner')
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
				// Outer scope stays live until `select` (C#): keep the outer
				// var alongside the group alias; the terminal select consumes
				// both via the fused groupJoin projection.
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
			const rawElem = inlinePlaceholders(op.element as string, values, clauseIndex, 'group')
			const rawKey = inlinePlaceholders(op.key as string, values, clauseIndex, 'group')
			const pair = carriedPairFor(ops, op)
			const elemFrag = applyLets(
				pair ? rewritePairFragment(rawElem, pair.outer, pair.inner) : rawElem,
				activeLets
			)
			const keyFrag = applyLets(
				pair ? rewritePairFragment(rawKey, pair.outer, pair.inner) : rawKey,
				activeLets
			)
			const keyScope = pair ? ['__pair'] : scope
			const identScope = new Set(keyScope)
			checkIdents(elemFrag, identScope, activeLets, new Set(), clauseIndex, 'group')
			checkIdents(keyFrag, identScope, activeLets, new Set(), clauseIndex, 'group')
			const keyLambda = makeLambda([keyScope[0]], keyFrag)
			try {
				parseValue(keyLambda as (entry: never) => unknown)
			} catch (e) {
				throw wrapParseError(e, clauseIndex, 'group', text)
			}
			// element must reference scope (validated); keyLambda reuse for element when element is the range var
			const intoVar = op.intoVar as string | null
			// stash for select lowering
			;(op as Record<string, unknown>).__scope = [...keyScope]
			;(op as Record<string, unknown>).__keyLambda = keyLambda
			if (intoVar) {
				;(op as Record<string, unknown>).__groupInto = {
					elem: elemFrag,
					key: keyFrag,
					alias: intoVar,
					scopeVar: keyScope[0],
				}
			}
			// The real `groupBy` lowers at the terminal select; `current` keeps
			// the pre-group source on `current` (NOT wrapped) so post-`into`
			// key-only `where` still sees a `.where` chainable.
			;(op as Record<string, unknown>).__pendingCurrent = current
			if (intoVar) scope = [intoVar]
			continue
		}
		if (type === 'selectInto') {
			// `select <expr> into <g>`: project then reset scope to <g>.
			const exprFrag = applyLets(
				inlinePlaceholders(op.expr as string, values, clauseIndex, 'select'),
				activeLets
			)
			const pair = carriedPairFor(ops, op)
			const scopedFrag = pair ? rewritePairFragment(exprFrag, pair.outer, pair.inner) : exprFrag
			checkIdents(
				scopedFrag,
				new Set(pair ? ['__pair'] : scope),
				activeLets,
				new Set(),
				clauseIndex,
				'select'
			)
			current = applySelect(
				current,
				scopedFrag,
				pair ? ['__pair'] : scope,
				activeLets,
				clauseIndex,
				text,
				ops,
				op
			)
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
			// Structural pass already normalized receiver form into ordinary
			// object form (BEFORE let rewrites) and dup-checked; `text` stays
			// the original for diagnostics.
			const selectFrag = (op.selectFrag as string) ?? text
			const rawFrag = inlinePlaceholders(selectFrag, values, clauseIndex, 'select')
			const pair = carriedPairFor(ops, op)
			const exprFrag = applyLets(
				pair ? rewritePairFragment(rawFrag, pair.outer, pair.inner) : rawFrag,
				activeLets
			)
			current = applySelect(
				current,
				exprFrag,
				pair ? ['__pair'] : scope,
				activeLets,
				clauseIndex,
				'select',
				ops,
				op
			)
			scope = ['__result']
			continue
		}
		fail(clauseIndex, 'select', text, `unsupported clause`)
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

/**
 * Nearest carried second-`from` (`__pair`) still live for this op: a
 * `selectMany` with `__carried` and no terminal select/selectInto after it.
 * Fragments addressing the outer/inner vars rewrite onto the pair scope.
 */
function carriedPairFor(
	ops: Record<string, unknown>[],
	cur: Record<string, unknown>
): { outer: string; inner: string } | null {
	const idx = ops.indexOf(cur)
	for (let i = idx - 1; i >= 0; i--) {
		const o = ops[i]
		if ((o.type as string) === 'select' || (o.type as string) === 'selectInto') return null
		if ((o.type as string) === 'selectMany' && (o as Record<string, unknown>).__carried)
			return {
				outer: (o as Record<string, unknown>).__outerVar as string,
				inner: (o as Record<string, unknown>).__innerVar as string,
			}
	}
	return null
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

/**
 * Pair-carry is also forced when the terminal `select` names the *inner*
 * variable while scope is still `<outer>`-only (`select { c: c.name, ... }`
 * with scope `c`): `opsAfterUse` sees the pre-carry scope only, so check
 * the select fragment for the inner var directly.
 */
function pairCarryUsesOuter(
	ops: Record<string, unknown>[],
	selectManyOp: Record<string, unknown>,
	innerVar: string
): boolean {
	const idx = ops.indexOf(selectManyOp)
	for (let i = idx + 1; i < ops.length; i++) {
		const o = ops[i]
		if ((o.type as string) !== 'select') continue
		if (mentionsIdent(((o.text as string) ?? '') as string, innerVar)) return true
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
		`join source must be Entry[] | table-name | QuerySource (got ${describeValue(innerVal)})`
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

/**
 * Outer var of the nearest preceding `join … into g` still live for this op
 * (the groupJoin fused at the terminal select, so `current` is the outer
 * source). Null when no such join is pending.
 */
function joinIntoOuterFor(
	ops: Record<string, unknown>[],
	cur: Record<string, unknown>
): string | null {
	const idx = ops.indexOf(cur)
	for (let i = idx - 1; i >= 0; i--) {
		const o = ops[i]
		if ((o.type as string) === 'select' || (o.type as string) === 'selectInto') return null
		if ((o.type as string) === 'groupJoin')
			return (o as Record<string, unknown>).__outerVar as string
	}
	return null
}

/**
 * Nearest preceding `select <expr> into g` whose continuation scope is still
 * live for this op (no terminal `select` in between consumed it).
 */
function selectIntoAlias(
	ops: Record<string, unknown>[],
	cur: Record<string, unknown>
): string | null {
	const idx = ops.indexOf(cur)
	for (let i = idx - 1; i >= 0; i--) {
		const o = ops[i]
		if (o.type === 'select') return null
		if (o.type === 'selectInto') return (o as Record<string, unknown>).intoVar as string
	}
	return null
}

/**
 * Nearest preceding `group ... into g` whose `into` scope is still live for
 * this op (no `select`/`selectInto` in between consumed it).
 */
function findGroupIntoOp(
	ops: Record<string, unknown>[],
	cur: Record<string, unknown>
): Record<string, unknown> | null {
	const idx = ops.indexOf(cur)
	for (let i = idx - 1; i >= 0; i--) {
		const o = ops[i]
		if (o.type === 'select' || o.type === 'selectInto') return null
		if (o.type === 'group' && (o as Record<string, unknown>).intoVar)
			return o as Record<string, unknown>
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
			parseScalarLambda(unwrap as (entry: never) => unknown)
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
			parseScalarLambda(lambda as (entry: never) => unknown)
			parseObject(lambda as (entry: never) => unknown)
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
			parseObject(lambda as (entry: never) => Record<string, unknown>)
		} catch (e) {
			throw wrapParseError(e, clauseIndex, 'select', text)
		}
	} else {
		try {
			parseScalarLambda(lambda as (entry: never) => unknown)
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
	const pending =
		(groupOp as Record<string, unknown>).__pendingCurrent !== undefined
			? {
					// `current` (not the stale stash): post-`into` key-only
					// `where` narrows the pre-group rows before grouping.
					current,
					keyLambda: (groupOp as Record<string, unknown>).__keyLambda as unknown,
					scope: ((groupOp as Record<string, unknown>).__scope as string[]) ?? _scope,
				}
			: null
	if (!pending) throw wrapParseError(new Error('group state missing'), clauseIndex, 'select', text)
	const gscope = pending.scope
	const keyLambda = pending.keyLambda
	// The `into g` var (or the pre-group range var for terminal groups) addresses
	// the group: `g.key` → `key`, `g.count()` → `entries.count()` (see rewriteGroupFragment).
	const intoVar = (groupOp as Record<string, unknown>).intoVar as string | null | undefined
	const groupAlias = typeof intoVar === 'string' && intoVar !== '' ? intoVar : gscope[0]
	const rawFrag0 = applyLets(
		inlinePlaceholders(
			(selectOp.selectFrag as string) ?? (selectOp.text as string),
			values,
			clauseIndex,
			'select'
		),
		lets
	)
	const rewritten0 = rawFrag0.trim()
	// Scalar group projection (`select g.key`) has no groupBy-result shape:
	// project an object (`select { k: g.key }`) or materialize first.
	if (!rewritten0.startsWith('{'))
		throw wrapParseError(
			new Error(
				'scalar group projection is not supported: project an object literal (e.g. select { k: g.key }) or materialize with toArray() first'
			),
			clauseIndex,
			'select',
			text
		)
	const rewritten = rewriteGroupFragment(rawFrag0, groupAlias)
	checkIdents(rewritten, new Set(['key', 'entries']), new Map(), new Set(), clauseIndex, 'select')
	const selSrc = `(key, entries) => (${rewritten})`
	let selector: unknown
	try {
		// eslint-disable-next-line @typescript-eslint/no-implied-eval
		selector = new Function(`return (${selSrc});`)()
		parseGroupResult(selector as (k: unknown, entries: unknown) => unknown)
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
	// AST-safe: `g.count()` → `entries.count()`, `g.key` → `key`;
	// a bare `g` (Identifier) is left for checkIdents to reject.
	try {
		const ast = parse(`(${frag})`, { ecmaVersion: 2020 })
		type Edit = { start: number; end: number; text: string }
		const edits: Edit[] = []
		const walk = (node: unknown): void => {
			if (node === null || typeof node !== 'object') return
			const n = node as Record<string, unknown>
			if (
				n.type === 'MemberExpression' &&
				(n as unknown as { computed?: boolean }).computed !== true &&
				(n.object as Record<string, unknown> | undefined)?.type === 'Identifier' &&
				((n.object as Record<string, unknown>).name as string) === alias
			) {
				const prop =
					(n.property as Record<string, unknown> | undefined)?.type === 'Identifier'
						? ((n.property as Record<string, unknown>).name as string)
						: null
				const m = n as unknown as { start: number; end: number }
				if (prop === 'key') edits.push({ start: m.start, end: m.end, text: 'key' })
				else if (prop !== null)
					edits.push({
						start: (n.object as unknown as { start: number }).start,
						end: (n.object as unknown as { start: number }).start + alias.length,
						text: 'entries',
					})
				for (const v of Object.values(n)) {
					if (Array.isArray(v)) {
						for (const x of v) walk(x)
					} else if (v !== null && typeof v === 'object') walk(v)
				}
				return
			}
			for (const v of Object.values(n)) {
				if (Array.isArray(v)) {
					for (const x of v) walk(x)
				} else if (v !== null && typeof v === 'object') walk(v)
			}
		}
		walk(ast)
		if (edits.length === 0) return frag
		edits.sort((a, b) => b.start - a.start)
		let out = frag
		for (const e of edits) {
			out = out.slice(0, e.start - 1) + e.text + out.slice(e.end - 1)
		}
		return out
	} catch {
		return frag
	}
}

function rewriteFragment(frag: string, scope: string[], mapping: Record<string, string>): string {
	const out = frag
	// tuple-carry: `outerVar.` → `__pair.__outer.`, `innerVar.` → `__pair.<inner>.` when scope is __pair
	if (scope[0] === '__pair') {
		// mapping carried via op extras would be needed; generic: `x.` → `__pair.x.`? handled by caller lambdas.
		return out
	}
	// join scope: `__join` means later fragments reference outer/inner vars;
	// the terminal select is fused, so no post-join fragments except select. Keep identity.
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
