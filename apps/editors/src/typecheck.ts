/**
 * Placeholder-aware checking for single-`from` queries (task 4.x).
 *
 * Resolves each `${src}` in `in` position through a caller-supplied element
 * resolver (the TS Server plugin wires it to the real `ts.Program`; tests
 * pass a stub), binds the range variable to that element type inside
 * `where`/`orderby`/`select` fragments, and reports:
 *
 *  - unknown member access (`u.nam`) reusing the runtime `checkIdents`
 *    error-string shape verbatim (`lq: clause N (kind) unknown range
 *    variable '<name>' (visible: ...) ...`) so Problems-panel text matches
 *    what the runtime tag throws for unresolvable names;
 *  - comparison operand mismatches (`u.age != 'Finance'` with `age: number`)
 *    naming both types (`number` vs `string`).
 *
 * Placeholders in value position are opaque spans -- never checked, never
 * interpolated. Scope is single-`from` only: group aliases (`g.key`/`g.count`)
 * and multi-source/join scoping are out of scope and skipped (no
 * diagnostics), owned by the follow-up.
 */

import {
	expandReceiverBody,
	markSourcePlaceholders,
	matchReceiverProjection,
	parseLqBody,
	sourcePlaceholderIndex,
} from '@linq.ts/lq/plugin'
import { parse } from 'acorn'

export interface LqTypeDiagnostic {
	start: number
	end: number
	message: string
}

/** Element-type view: member name -> TS type string (`number`, `string`, ...). */
export type ElementProps = ReadonlyMap<string, string>

/** Resolve the `${i}` placeholder to its element's members, or null to skip. */
export type ElementResolver = (placeholderIndex: number) => ElementProps | null

interface Fragment {
	index: number
	kind: string
	text: string
}

/** Structural gate: single-`from`, no join/group/second-from/let subqueries. */
export function analyzeSingleFrom(body: string): {
	rangeVar: string
	sourceIndex: number
	fragments: Fragment[]
} | null {
	let marked: string
	let count: number
	try {
		;({ marked, count } = markSourcePlaceholders(body))
	} catch {
		return null
	}
	void count
	let parsed: { clauses: Array<{ index: number; kind: string; text: string }> }
	try {
		parsed = parseLqBody(marked, 0)
	} catch {
		return null
	}
	if (parsed.clauses.length === 0 || parsed.clauses[0].kind !== 'from') return null
	// Single-source scope: exactly one `from`, no join/group/second-from.
	const froms = parsed.clauses.filter((c) => c.kind === 'from')
	if (froms.length !== 1) return null
	if (parsed.clauses.some((c) => c.kind === 'join' || c.kind === 'group')) return null
	const NUL = String.fromCharCode(0)
	const fromText = froms[0].text.replace(new RegExp(`${NUL}(\\d+)${NUL}`, 'g'), '${$1}')
	const m = fromText.trim().match(/^([A-Za-z_][A-Za-z0-9_]*)\s+in\s+(.+)$/s)
	if (!m) return null
	const srcIdx = sourcePlaceholderIndex(m[2].trim().replace(/\$\{(\d+)\}/g, `${NUL}$1${NUL}`))
	if (srcIdx === null) return null
	return {
		rangeVar: m[1],
		sourceIndex: srcIdx,
		fragments: parsed.clauses
			.filter((c) => c.kind === 'where' || c.kind === 'orderby' || c.kind === 'select')
			.map((c) => ({ index: c.index, kind: c.kind, text: c.text })),
	}
}

/** Expand a receiver-shorthand select when the receiver is the range var. */
function expandReceiverSelect(fragment: string, rangeVar: string): string {
	try {
		const m = matchReceiverProjection(fragment)
		if (!m || m.receiver !== rangeVar) return fragment
		return expandReceiverBody(m.receiver, m.body)
	} catch {
		return fragment
	}
}

/** `u` in `u.nam`, or null for `Math.floor` / globals. */
function memberBase(member: { object?: unknown }): string | null {
	const obj = member.object as { type?: string; name?: string } | undefined
	return obj?.type === 'Identifier' ? (obj.name ?? null) : null
}

function memberProp(member: { property?: unknown; computed?: boolean }): string | null {
	if (member.computed === true) return null
	const prop = member.property as { type?: string; name?: string } | undefined
	return prop?.type === 'Identifier' ? (prop.name ?? null) : null
}

/**
 * Walk an acorn fragment AST collecting (a) unknown member accesses on the
 * range var and (b) comparison mismatches (member type vs literal side).
 */
function checkFragment(
	fragment: string,
	rangeVar: string,
	elementProps: ElementProps,
	clauseIndex: number,
	kind: string
): string[] {
	const errors: string[] = []
	// Value-position placeholders lower to `0` (opaque + skipped): `!= 0`
	// keeps the comparison parseable without flagging the placeholder.
	const NUL = String.fromCharCode(0)
	// Receiver shorthand (`u.{ id, ... }`) is not a JS expression: expand it
	// to the ordinary object form first so unknown members (`u.nam`) report
	// exactly as they do for `select { nam: u.nam }`. Malformed bodies stay
	// unexpanded and fail the parse below silently, as before.
	const selectFrag = expandReceiverSelect(fragment, rangeVar)
	const lowered = selectFrag.replace(new RegExp(`${NUL}\\d+${NUL}`, 'g'), '0')
	let ast: unknown
	try {
		ast = parse(`(${lowered})`, { ecmaVersion: 2020 })
	} catch {
		return errors
	}
	const JS_GLOBALS = new Set([
		'Math',
		'Number',
		'String',
		'Boolean',
		'Date',
		'JSON',
		'Object',
		'Array',
	])
	const failUnknown = (name: string): string =>
		`lq: clause ${clauseIndex} (${kind}) unknown range variable '${name}' (visible: ${rangeVar}) \u2014 check the spelling (join/group/let/second-from/into introduce new range variables): \`${fragment.trim()}\``
	const literalKind = (node: { type?: string; value?: unknown }): string | null => {
		if (node?.type !== 'Literal') return null
		const v = (node as { value?: unknown }).value
		if (typeof v === 'string') return 'string'
		if (typeof v === 'number') return 'number'
		if (typeof v === 'boolean') return 'boolean'
		if (v === null) return 'null'
		return null
	}
	const memberType = (node: unknown): string | null => {
		const n = node as { type?: string; object?: unknown; property?: unknown; computed?: boolean }
		if (n?.type !== 'MemberExpression' || n.computed === true) return null
		if (memberBase({ object: n.object }) !== rangeVar) return null
		const prop = memberProp({ property: n.property, computed: n.computed })
		if (prop === null) return null
		return elementProps.get(prop) ?? null
	}
	const walk = (node: unknown, parent: unknown): void => {
		if (node === null || typeof node !== 'object') return
		const n = node as Record<string, unknown> & {
			type?: string
			operator?: string
			left?: unknown
			right?: unknown
		}
		if (n.type === 'MemberExpression' && (n as { computed?: boolean }).computed !== true) {
			const base = memberBase({ object: n.object as { object?: unknown } as never })
			const p = parent as { type?: string } | null
			const isCalleeProp = p?.type === 'CallExpression'
			if (base === rangeVar && !isCalleeProp) {
				const prop = memberProp({
					property: n.property,
					computed: (n as { computed?: boolean }).computed,
				})
				if (prop !== null && !elementProps.has(prop) && !JS_GLOBALS.has(prop)) {
					errors.push(failUnknown(`${rangeVar}.${prop}`))
				}
			}
		}
		if (
			n.type === 'BinaryExpression' &&
			typeof n.operator === 'string' &&
			['!=', '==', '===', '!==', '<', '>', '<=', '>='].includes(n.operator)
		) {
			const lt = memberType(n.left)
			const rt = memberType(n.right)
			const ll = literalKind(n.left as { type?: string; value?: unknown })
			const rl = literalKind(n.right as { type?: string; value?: unknown })
			const pair: [string | null, string | null] | null =
				lt !== null && rl !== null ? [lt, rl] : rt !== null && ll !== null ? [rt, ll] : null
			if (pair !== null && pair[0] !== pair[1] && pair[0] !== 'null' && pair[1] !== 'null') {
				errors.push(
					`lq: clause ${clauseIndex} (${kind}) type mismatch: ${pair[0]} vs ${pair[1]}: \`${fragment.trim()}\``
				)
			}
		}
		for (const v of Object.values(n)) {
			if (Array.isArray(v)) {
				for (const x of v) walk(x, node)
			} else if (v !== null && typeof v === 'object') walk(v, node)
		}
	}
	walk(ast, null)
	return errors
}

export function checkSingleFromTemplate(
	body: string,
	resolve: ElementResolver
): Array<{ clauseIndex: number; kind: string; message: string }> {
	const plan = analyzeSingleFrom(body)
	if (!plan) return []
	const props = resolve(plan.sourceIndex)
	if (!props) return []
	const out: Array<{ clauseIndex: number; kind: string; message: string }> = []
	for (const f of plan.fragments) {
		for (const message of checkFragment(f.text, plan.rangeVar, props, f.index, f.kind)) {
			out.push({ clauseIndex: f.index, kind: f.kind, message })
		}
	}
	return out
}
