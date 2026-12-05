<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/editors/vscode">Editors</a></li>
		<li>TS Server plugin</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">TS Server plugin</h1>
<p class="py-4 opacity-80">
	The TypeScript Server plugin proxies <code>getSemanticDiagnostics</code> and reports <code>validateSourceWithRanges</code> diagnostics inside <code>lq</code> templates. Tag resolution: <code>tsconfig.json</code> plugin entry <code>tagName</code> &gt; VSCode <code>lq.tagName</code> &gt; <code>&quot;lq&quot;</code>.
</p>

<Code snippet={codeHtml['editors-tsplugin']} />
<DocsNav
	next={{ href: '/', label: 'Overview' }}
	related={[{ href: '/lq/syntax-v1', label: 'LQ syntax (v1)' }]}
/>
