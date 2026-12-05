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
	<code>KnexQueryProvider</code> wraps a knex instance. <code>from(table)</code> starts a query root; <code>table(name)</code> starts a writable root (plain views stay read-only). <code>range / repeat / empty</code> compile to recursive CTEs.
</p>

<Code snippet={codeHtml['knex-provider']} />
<DocsNav
	next={{ href: '/knex/sql-lowering', label: 'SQL lowering' }}
	related={[{ href: '/core/cud', label: 'Writes (CUD)' }]}
/>
