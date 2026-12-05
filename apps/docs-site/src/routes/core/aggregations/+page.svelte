<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/core/filtering">Core</a></li>
		<li>Aggregations</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Aggregations</h1>
<p class="py-4 opacity-80">
	<code>count / sum / avg / min / max</code> fold a sequence to a scalar; <code>groupBy</code> partitions it first so each group aggregates independently.
</p>

<Code snippet={codeHtml['core-agg']} />
<DocsNav
	next={{ href: '/core/cud', label: 'Writes (CUD)' }}
	related={[{ href: '/core/cud', label: 'Writes' }]}
/>
