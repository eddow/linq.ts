<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/editors/vscode">Editors</a></li>
		<li>VSCode extension</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">VSCode extension</h1>
<p class="py-4 opacity-80">
	The <code>linq-ts.lq</code> extension ships TextMate colouring plus semantic tokens from one VSIX. Regenerate the packed dir, verify the freshness gate, then F5 into an Extension Development Host.
</p>

<Code snippet={codeHtml['editors-vscode']} />
<DocsNav
	next={{ href: '/editors/ts-plugin', label: 'TS Server plugin' }}
	related={[{ href: '/lq/grammars', label: 'Grammars' }]}
/>
