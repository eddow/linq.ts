declare module './svelte.config.js' {
	const config: {
		compilerOptions?: Record<string, unknown>
		preprocess?: unknown
		[key: string]: unknown
	}
	export default config
}

export {}
