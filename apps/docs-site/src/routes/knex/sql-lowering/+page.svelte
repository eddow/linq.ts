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
	Every operator clones the builder; only terminals (<code>toArray()</code>, <code>first()</code>, <code>count()</code>, &hellip;) execute — including <code>sequenceEqual</code>, which probes with <code>COUNT</code> first and skips the row fetch on a length mismatch. <code>toQueryPlan()</code> returns a one-element array today because every query lowers to a single statement. <code>toSQL()</code> / <code>toQueryPlan()</code> inspect the single parameterized statement without running it (<code>executedQueries</code> stays empty).
</p>

<Code snippet={codeHtml['knex-sql']} />
<DocsNav
	next={{ href: '/knex/streaming', label: 'Streaming' }}
	related={[{ href: '/core/joins', label: 'Joins' }]}
/>
