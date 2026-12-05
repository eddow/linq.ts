<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/lq/syntax-v1">LQ DSL</a></li>
		<li>Joins & grouping</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">LQ joins & grouping</h1>
<p class="py-4 opacity-80">
	<code>join &hellip; in &hellip; on &hellip; equals &hellip;</code> pairs sources; <code>into g</code> keeps the group for <code>groupJoin</code>, and <code>from v in g.DefaultIfEmpty()</code> makes it a left join. <code>group &hellip; by &hellip; into g</code> continues the query with the group in scope.
</p>

<Code snippet={codeHtml['lq-group']} />
<DocsNav
	next={{ href: '/lq/expressions', label: 'Expression language' }}
	related={[{ href: '/core/joins', label: 'Joins' }]}
/>
