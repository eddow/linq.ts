<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="hero bg-base-200 rounded-box">
	<div class="hero-content text-center py-16">
		<div class="max-w-2xl">
			<div class="badge badge-primary mb-4">C# LINQ-style queries in TypeScript</div>
			<h1 class="text-5xl font-bold">linq.ts</h1>
			<p class="py-6 text-lg opacity-80">
				One composable API over in-memory rows and SQL. Write the query once — run it
				against arrays with <code>@linq.ts/core</code>, against Postgres/SQLite with
				<code>@linq.ts/knex</code>, or spell it as a comprehension with <code>@linq.ts/lq</code>.
			</p>
			<div class="flex gap-2 justify-center flex-wrap">
				<a href="/install" class="btn btn-primary">Get started</a>
				<a href="/quickstart" class="btn btn-outline">Quickstart</a>
				<a href="/core/filtering" class="btn btn-ghost">Core guides</a>
			</div>
		</div>
	</div>
</div>

<div class="grid md:grid-cols-3 gap-4 mt-8">
	<div class="card bg-base-100 border border-base-200">
		<div class="card-body">
			<h2 class="card-title">In-memory</h2>
			<p class="opacity-70 text-sm">
				<code>from</code> / <code>range</code> / <code>repeat</code> / <code>empty</code> — deferred pipelines,
				value-equality set ops, sync + async terminals.
			</p>
			<div class="card-actions justify-end">
				<a href="/core/filtering" class="btn btn-sm">Core</a>
			</div>
		</div>
	</div>
	<div class="card bg-base-100 border border-base-200">
		<div class="card-body">
			<h2 class="card-title">SQL via Knex</h2>
			<p class="opacity-70 text-sm">
				One statement per terminal, <code>toSQL()</code> inspection, cursor streaming,
				statement budgets.
			</p>
			<div class="card-actions justify-end">
				<a href="/knex/provider" class="btn btn-sm">Knex</a>
			</div>
		</div>
	</div>
	<div class="card bg-base-100 border border-base-200">
		<div class="card-body">
			<h2 class="card-title">LQ comprehension</h2>
			<p class="opacity-70 text-sm">
				<code>lq`from / where / orderby / select`</code> desugars to the same fluent calls — no
				second execution path.
			</p>
			<div class="card-actions justify-end">
				<a href="/lq/syntax-v1" class="btn btn-sm">LQ</a>
			</div>
		</div>
	</div>
</div>

<div class="mt-8">
	<h2 class="font-bold mb-2">Install once, query everywhere</h2>
	<Code snippet={codeHtml['home-install']} />
</div>

<div class="alert alert-info mt-8">
	<svg
		xmlns="http://www.w3.org/2000/svg"
		fill="none"
		viewBox="0 0 24 24"
		class="stroke-current shrink-0 w-6 h-6"
	>
		<title>Information</title>
		<path
			stroke-linecap="round"
			stroke-linejoin="round"
			stroke-width="2"
			d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
		></path>
	</svg>
	<span
		>The reference specs live in <code>openspec/specs/*</code>. These guides distill them into
		copyable examples.</span
	>
</div>
<DocsNav
	next={{ href: '/install', label: 'Installation' }}
	related={[{ href: '/quickstart', label: 'Quickstart' }]}
/>
