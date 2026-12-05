<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/core/filtering">Core</a></li>
		<li>Joins</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Joins</h1>
<p class="py-4 opacity-80">
	Correlated joins pair each outer row with matching inner rows. The result selector shapes the pair — the same IR the SQL provider lowers to <code>JOIN</code>.
</p>

<Code snippet={codeHtml['core-join']} />
<DocsNav
	next={{ href: '/core/set-ops', label: 'Set operations' }}
	related={[{ href: '/knex/sql-lowering', label: 'SQL lowering' }]}
/>
