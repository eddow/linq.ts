/**
 * `@linq.ts/lq-editors` — editor-surplus language service (private, never on npm).
 *
 * TypeScript Server plugin first, LSP wrapper second. Distributed via editor
 * channels (VS Marketplace / OpenVSX / direct download, Marketplace id
 * `linq-ts.lq`), never installed by `npm install` of the library.
 *
 * Scope (decided in `lq-parity-finishing`, task 5.1): diagnostics parity.
 * The service locates `` lq`...` `` templates and reports diagnostics reusing
 * the runtime error strings verbatim. Member completion/hover for
 * single-`from` queries is the named follow-up (`lq-editor-completion`):
 * infer the element type of `in ${src}` from the TypeScript program and
 * propagate the range-variable type through `where`/`orderby`/`select`.
 * Never blocks builds: conservative `unknown` fallback.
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

export const LqServerPlugin = { name: 'lq-editors', findLqTemplates, diagnosticsFor }
export default LqServerPlugin
