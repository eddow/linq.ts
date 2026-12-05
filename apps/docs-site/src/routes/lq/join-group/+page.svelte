<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/lq/syntax">LQ DSL</a></li>
		<li>Joins & grouping</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Joins & grouping</h1>
<p class="py-4 opacity-80">
	<code>join</code> pairs sources; <code>into g</code> keeps the group for <code>groupJoin</code> — <code>g</code> is itself a subquery of the matches (possibly empty), composable with <code>count / sum / avg / min / max</code> and <code>entries.where(&hellip;)</code> filters. A <code>join&hellip;into g</code> immediately followed by <code>from v in g.DefaultIfEmpty()</code> is special-cased into a SQL <code>LEFT JOIN</code>: unmatched outers survive with null/default fields on both providers. <code>group</code> with <code>into g</code> continues the query with the group in scope.
</p>

<Code snippet={codeHtml['lq-group']} />
<DocsNav
	next={{ href: '/lq/expressions', label: 'Expression language' }}
	related={[{ href: '/core/joins', label: 'Joins' }]}
/>
