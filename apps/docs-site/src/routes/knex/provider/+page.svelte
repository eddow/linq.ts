<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/knex/provider">Knex SQL</a></li>
		<li>Provider setup</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Provider setup</h1>
<p class="py-4 opacity-80">
	<code>KnexQueryProvider</code> wraps a knex instance. <code>from(table)</code> starts a read-only query root — use it for everything that only reads. <code>table(name)</code> starts a writable root carrying the table handle; derived views stay read-only even on a writable provider. <code>range / repeat / empty</code> compile to recursive CTEs, so generated sequences never round-trip through JS. Compose the CUD engine in your <code>lib/db.ts</code> so every import shares it.
</p>

<Code snippet={codeHtml['knex-provider']} />
<DocsNav
	next={{ href: '/knex/sql-lowering', label: 'SQL lowering' }}
	related={[{ href: '/cud-engines', label: 'CUD engines' }]}
/>
