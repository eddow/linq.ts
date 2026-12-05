/**
 * `@linq.ts/lq` — C#-parity query-comprehension DSL as a tagged template.
 *
 * `lq` is a default-export tag returning a lazy `QuerySource` (no new
 * execution path: the template desugars to existing `where`/`select`/
 * `orderBy`/`join`/`groupBy` calls and inherits both providers unchanged).
 *
 * Import boundary: this entry (".") is runtime-neutral and never imports
 * node-only code (`plugin.ts`). The build plugin lives in `./plugin` and
 * the editor grammars in `./grammars`.
 */
import type { QuerySource } from '@linq.ts/core'
import { desugar } from './desugar'
import { parseLqBody } from './parser'

export { GRAMMAR_DEF, LQ_VERSION } from './grammar-def'
export type { ParsedClause, ParsedQuery } from './parser'
export { LqSyntaxError } from './parser'

const NUL = String.fromCharCode(0)

/** Interleave `strings` with NUL markers so each placeholder keeps its index.
 *
 * @param strings - template literal raw strings
 * @returns body with `\0{i}\0` markers where each `${...}` stood
 */
export function interleave(strings: TemplateStringsArray): string {
	let body = strings[0]
	for (let i = 1; i < strings.length; i++) {
		body += `${NUL}${i - 1}${NUL}${strings[i]}`
	}
	return body
}

/** Validate-only entry used by the build plugin (no provider needed).
 *
 * Runs the full `desugar` validation pass with stub values: structural checks
 * (single/carried `from`, `join`/`group` shape, terminal `select`) plus expression
 * checks. Throws the same `lq: clause N (kind) …` error the runtime tag throws.
 *
 * @param strings - template literal raw strings
 * @param valuesLength - how many `${...}` values the template carries
 * @throws {LqSyntaxError} on any structural or expression error
 */
export function validateLqTemplate(strings: TemplateStringsArray, valuesLength: number): void {
	const body = interleave(strings)
	parseLqBody(body, valuesLength)
}

function lqTag<Output = unknown>(
	strings: TemplateStringsArray,
	...values: unknown[]
): QuerySource<Output> {
	const body = interleave(strings)
	const plan = desugar<Output>(body, values)
	return plan.run()
}

export default lqTag
export { lqTag as lq }
