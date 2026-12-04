/** node-only: write version-stamped generated/vscode-lq/ from grammar-def. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LQ_VERSION } from '../src/grammar-def'
import { getTextMateGrammar } from '../src/grammars'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'generated', 'vscode-lq')
mkdirSync(outDir, { recursive: true })
const grammar = getTextMateGrammar()
writeFileSync(
	join(outDir, 'lq.tmLanguage.json'),
	JSON.stringify({ ...grammar, version: LQ_VERSION }, null, 2)
)
writeFileSync(
	join(outDir, 'package.json'),
	JSON.stringify(
		{
			name: 'vscode-lq',
			version: LQ_VERSION,
			contributes: {
				grammars: [{ language: 'lq', scopeName: 'source.lq', path: './lq.tmLanguage.json' }],
			},
		},
		null,
		2
	)
)
console.log(`emitted vscode-lq v${LQ_VERSION}`)
