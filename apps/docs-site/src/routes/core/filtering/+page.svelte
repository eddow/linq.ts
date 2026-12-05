<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/core/filtering">Core</a></li>
		<li>Filtering</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Filtering</h1>
<p class="py-4 opacity-80">
	<code>where</code> narrows rows; the <code>first/single/last/elementAt</code> family picks elements, with <code>*OrDefault</code> variants that return <code>dft ?? null</code> instead of throwing. The throwing family raises <code>InvalidOperationException</code> naming the operator — <code>Sequence contains no elements (first)</code>, <code>Sequence contains more than one element (single)</code>, <code>Index N is out of range (elementAt)</code>. <code>single*</code> rethrows on more-than-one even in its <code>OrDefault</code> form.
</p>

<Code snippet={codeHtml['core-filter']} />
<DocsNav
	next={{ href: '/core/projection', label: 'Projection' }}
	related={[{ href: '/core/aggregations', label: 'Aggregations' }]}
/>
