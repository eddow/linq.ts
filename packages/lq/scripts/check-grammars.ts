/** node-only CI: fail when generated/vscode-lq/ is stale. */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LQ_VERSION } from '../src/grammar-def'
import { getTextMateGrammar } from '../src/grammars'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const expected = JSON.stringify({ ...getTextMateGrammar(), version: LQ_VERSION }, null, 2)
const actual = readFileSync(join(root, 'generated', 'vscode-lq', 'lq.tmLanguage.json'), 'utf8')
if (actual !== expected) {
	console.error('stale generated/vscode-lq artifacts — run emit:vscode')
	process.exit(1)
}
console.log('grammars fresh')
