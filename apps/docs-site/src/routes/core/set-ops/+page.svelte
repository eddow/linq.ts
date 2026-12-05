<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/core/filtering">Core</a></li>
		<li>Set operations</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Set operations</h1>
<p class="py-4 opacity-80">
	<code>union</code> / <code>intersect</code> / <code>except</code> (plus <code>*By</code> keyed variants), <code>concat</code>, <code>distinct</code>, and <code>sequenceEqual</code> — all by <code>stableKey</code> value-equality.
</p>

<Code snippet={codeHtml['core-setops']} />
<DocsNav
	next={{ href: '/core/aggregations', label: 'Aggregations' }}
	related={[{ href: '/core/joins', label: 'Joins' }]}
/>
