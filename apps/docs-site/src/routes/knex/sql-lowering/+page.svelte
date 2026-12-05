<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/knex/provider">Knex SQL</a></li>
		<li>SQL lowering</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">SQL lowering</h1>
<p class="py-4 opacity-80">
	Every operator clones the builder; only terminals execute. <code>toSQL()</code> / <code>toQueryPlan()</code> inspect the single parameterized statement without running it (<code>executedQueries</code> stays empty).
</p>

<Code snippet={codeHtml['knex-sql']} />
<DocsNav
	next={{ href: '/knex/streaming', label: 'Streaming' }}
	related={[{ href: '/core/joins', label: 'Joins' }]}
/>
