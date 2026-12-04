import { defineConfig } from 'tsdown'

// Single-entry build for the TS Server plugin (`dist/`). The VSCode
// extension host entry (`src/extension.ts`) is bundled separately by
// `emit:vscode` into `generated/vscode-lq/dist/` so `dist/` cleaning never
// wipes the packed extension output.
export default defineConfig({
	entry: ['src/index.ts'],
	format: ['esm', 'cjs'],
	dts: true,
	clean: true,
	sourcemap: true,
	outExtensions: (ctx) => ({
		js: ctx.format === 'cjs' ? '.cjs' : '.js',
		dts: ctx.format === 'cjs' ? '.d.cts' : '.d.ts',
	}),
})
