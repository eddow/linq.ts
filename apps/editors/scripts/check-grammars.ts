/** node-only CI: fail when the editor VSCode artifact is stale. */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getTextMateGrammar, LQ_VERSION } from '@linq.ts/lq/grammars'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const expected = JSON.stringify({ ...getTextMateGrammar(), version: LQ_VERSION }, null, 2)
const actual = readFileSync(join(root, 'generated', 'vscode-lq', 'lq.tmLanguage.json'), 'utf8')
if (actual !== expected) {
	console.error('stale editor vscode-lq artifact — run emit:vscode in apps/editors')
	process.exit(1)
}
console.log('grammars fresh')
