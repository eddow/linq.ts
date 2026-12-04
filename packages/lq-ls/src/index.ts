/**
 * `@linq.ts/ls` — TypeScript Server plugin first, LSP wrapper second.
 *
 * v1 scope: locate `` lq`...` `` templates, infer the element type of
 * `in ${src}` from the TypeScript program, propagate the range-variable
 * type through `where`/`orderby`/`select` fragments, and offer member
 * completion/hover plus diagnostics reusing the runtime error strings
 * verbatim. Never blocks builds: conservative `unknown` fallback.
 *
 * Diagnostics reuse the SAME validator as the build plugin (which runs the
 * SAME desugar path as the runtime tag), so strings are verbatim identical.
 */
import { findLqTemplates, validateSource } from '@linq.ts/lq/plugin'

export type { LqTemplateInfo } from './types'
export { findLqTemplates }

export function diagnosticsFor(source: string, id: string): string[] {
	return validateSource(source, id)
}

export const LqServerPlugin = { name: 'lq-language-server', findLqTemplates, diagnosticsFor }
export default LqServerPlugin
