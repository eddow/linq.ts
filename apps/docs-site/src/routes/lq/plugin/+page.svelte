<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/lq/syntax-v1">LQ DSL</a></li>
		<li>Build plugin</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Build plugin</h1>
<p class="py-4 opacity-80">
	<code>@linq.ts/lq/plugin</code> (node-only) finds templates, validates them with runtime-identical diagnostics, and — in <code>compile</code> mode — emits <code>from(&hellip;).where(&hellip;).select(&hellip;)</code> for analyzable templates, falling back to the runtime tag otherwise.
</p>

<Code snippet={codeHtml['lq-plugin']} />
<DocsNav
	next={{ href: '/lq/grammars', label: 'Grammars' }}
	related={[{ href: '/editors/vscode', label: 'VSCode extension' }]}
/>
