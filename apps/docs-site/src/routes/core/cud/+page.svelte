<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/core/filtering">Core</a></li>
		<li>Writes (CUD)</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Writes (CUD)</h1>
<p class="py-4 opacity-80">
	Write commands run through <code>provider.execute(target, cmd)</code>. Empty-object <code>{'match ({})'}</code> selects the whole table and throws unless <code>allowFullTable: true</code>. Snapshots are <code>structuredClone</code>d.
</p>

<Code snippet={codeHtml['core-cud']} />
<DocsNav
	next={{ href: '/knex/provider', label: 'Provider setup' }}
	related={[{ href: '/knex/streaming', label: 'Streaming' }]}
/>
