<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/knex/provider">Knex SQL</a></li>
		<li>Streaming</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Streaming</h1>
<p class="py-4 opacity-80">
	Queries are <code>AsyncIterable</code>: <code>for await</code> opens a cursor and never buffers the full set — and <code>break</code> closes the cursor after the fetched batches instead of draining the table. Diagnostics tests assert one statement per composed query.
</p>

<Code snippet={codeHtml['knex-stream']} />
<DocsNav
	next={{ href: '/knex/diagnostics', label: 'Diagnostics & budgets' }}
	related={[{ href: '/knex/diagnostics', label: 'Diagnostics' }]}
/>
