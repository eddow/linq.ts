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
 *
 * Tag resolution order: tsconfig `compilerOptions.plugins` entry `tagName`
 * first, then VSCode `lq.tagName` forwarded via `onConfigurationChanged`,
 * defaulting to `"lq"`.
 */
import { findLqTemplates, validateSource, validateSourceWithRanges } from '@linq.ts/lq/plugin'

export type { LqTemplateInfo } from './types'
export { findLqTemplates, validateSource, validateSourceWithRanges }

export const DEFAULT_LQ_TAG = 'lq'

export function diagnosticsFor(source: string, id: string, tag = DEFAULT_LQ_TAG): string[] {
	return validateSource(source, id, tag)
}

export interface LqTsServerPluginOptions {
	tagName?: string
}

/** One `compilerOptions.plugins` entry: open-ended, `tagName` is ours. */
export interface LqTsServerPluginEntry {
	name?: string
	tagName?: string
	[key: string]: unknown
}

export interface LqTsServerPluginInfo {
	languageService: {
		getSemanticDiagnostics?(fileName: string): readonly unknown[]
		[key: string]: unknown
	}
	languageServiceHost: {
		readFile?(fileName: string): string | undefined
		getScriptSnapshot?(
			fileName: string
		): { getText(s: number, e: number): string; getLength(): number } | undefined
		[key: string]: unknown
	}
	config?: LqTsServerPluginOptions
	project?: {
		getCompilerOptions?(): { plugins?: LqTsServerPluginEntry[] }
		onConfigurationChanged?: (handler: (config: unknown) => void) => void
		[key: string]: unknown
	}
}

export function resolveTag(
	tsconfigTag: string | undefined,
	configuredTag: string | undefined
): string {
	if (tsconfigTag && tsconfigTag.length > 0) return tsconfigTag
	if (configuredTag && configuredTag.length > 0) return configuredTag
	return DEFAULT_LQ_TAG
}

export function readTsconfigTag(project: LqTsServerPluginInfo['project']): string | undefined {
	try {
		const plugins = project?.getCompilerOptions?.()?.plugins
		if (Array.isArray(plugins)) {
			for (const p of plugins) {
				const tag = p?.tagName
				if (typeof tag === 'string' && tag.length > 0) return tag
			}
		}
	} catch {
		// Conservative fall-through.
	}
	return undefined
}

export function isTsFile(fileName: string): boolean {
	return /\.(m|c)?(ts|js)x?$/.test(fileName.toLowerCase())
}

export function offsetToPosition(source: string, offset: number): { line: number; offset: number } {
	let line = 0
	let lastLineStart = 0
	const end = Math.min(offset, source.length)
	for (let i = 0; i < end; i++) {
		if (source[i] === '\n') {
			line++
			lastLineStart = i + 1
		}
	}
	return { line, offset: offset - lastLineStart }
}

function readSourceText(info: LqTsServerPluginInfo, fileName: string): string | undefined {
	try {
		const direct = info.languageServiceHost.readFile?.(fileName)
		if (typeof direct === 'string') return direct
		const snap = info.languageServiceHost.getScriptSnapshot?.(fileName)
		if (snap) return snap.getText(0, snap.getLength())
	} catch {
		return undefined
	}
	return undefined
}

export function create(info: LqTsServerPluginInfo): LqTsServerPluginInfo['languageService'] {
	let configuredTag: string | undefined = info.config?.tagName
	const tsconfigTag = readTsconfigTag(info.project)
	if (typeof info.project?.onConfigurationChanged === 'function') {
		try {
			info.project.onConfigurationChanged((config: unknown) => {
				if (config && typeof config === 'object') {
					const tag = (config as Record<string, unknown>)['tagName']
					if (typeof tag === 'string') configuredTag = tag
				}
			})
		} catch {
			// Hosts without forwarding keep the startup tag.
		}
	}
	const proxy = { ...info.languageService }
	const prior = info.languageService.getSemanticDiagnostics?.bind(info.languageService)
	proxy.getSemanticDiagnostics = (fileName: string): readonly unknown[] => {
		const prev = (prior?.(fileName) ?? []) as readonly unknown[]
		if (!isTsFile(fileName)) return prev
		const source = readSourceText(info, fileName)
		if (typeof source !== 'string' || source.length === 0) return prev
		const freshTsconfig = readTsconfigTag(info.project) ?? tsconfigTag
		const tag = resolveTag(freshTsconfig, configuredTag)
		let ranges: { start: number; end: number; message: string }[] = []
		try {
			ranges = validateSourceWithRanges(source, fileName, tag)
		} catch {
			return prev
		}
		if (ranges.length === 0) return prev
		const mapped = ranges.map((r) => ({
			file: fileName,
			start: offsetToPosition(source, r.start),
			length: Math.max(1, r.end - r.start),
			category: 1,
			code: 60100,
			messageText: r.message,
			source: 'lq',
		}))
		return [...prev, ...mapped]
	}
	return proxy
}

function init(): { create: typeof create } {
	return { create }
}

export const LqServerPlugin = { name: 'lq-editors', findLqTemplates, diagnosticsFor, create }
export default init
