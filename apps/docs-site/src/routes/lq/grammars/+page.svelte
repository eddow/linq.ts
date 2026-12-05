<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/lq/syntax-v1">LQ DSL</a></li>
		<li>Grammars</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Grammars</h1>
<p class="py-4 opacity-80">
	<code>grammar-def.ts</code> is the single source of truth (<code>GRAMMAR_DEF</code>, <code>LQ_VERSION</code>); <code>grammars.ts</code> builds the TextMate, Monarch, and Tree-sitter artifacts from it — the same tables the editors ship.
</p>

<Code snippet={codeHtml['lq-grammar']} />
<DocsNav
	next={{ href: '/editors/vscode', label: 'VSCode extension' }}
	related={[{ href: '/editors/ts-plugin', label: 'TS Server plugin' }]}
/>
