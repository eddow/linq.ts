<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/knex/provider">Knex SQL</a></li>
		<li>Diagnostics & budgets</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Diagnostics & budgets</h1>
<p class="py-4 opacity-80">
	Boolean columns travel as <code>CASE WHEN</code> private-use markers so sqlite <code>0/1</code> round-trips to <code>true/false</code>. Unsupported shapes (arbitrary <code>aggregateBy</code> folds, <code>reverse()</code> without ordering, in-memory join sides) throw explicitly — materialize with <code>toArray()</code> first.
</p>

<h2 class="text-2xl font-bold mt-6">Write path</h2>
<div class="mt-2">
<Code snippet={codeHtml['knex-cud']} />
</div>

<h2 class="text-2xl font-bold mt-6">Inspect path</h2>
<div class="mt-2">
<Code snippet={codeHtml['knex-sql']} />
</div>
<DocsNav
	next={{ href: '/lq/syntax-v1', label: 'LQ syntax (v1)' }}
	related={[{ href: '/knex/streaming', label: 'Streaming' }]}
/>
