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
	One composed query compiles to one SQL statement — <code>tests/diagnostics.test.ts</code> asserts this per operator via <code>executedQueries</code> (the exhaustive sql + bindings log). Inspect without executing: <code>toSQL()</code> / <code>toQueryPlan()</code> leave <code>executedQueries</code> empty. Whatever the provider can't lower, it rejects explicitly — materialize with <code>toArray()</code> first. Two recurring reasons: booleans travel as <code>CASE WHEN</code> private-use markers (so sqlite <code>0/1</code> round-trips to <code>true/false</code>), which some expressions can't consume; and mixed knex/in-memory set-op sides always evaluate client-side instead of emitting SQL.
</p>

<h2 class="text-2xl font-bold mt-6">Error catalog (selection)</h2>
<div class="overflow-x-auto mt-2">
	<table class="table table-zebra table-sm">
		<thead>
			<tr>
				<th>Error</th>
				<th>Meaning</th>
			</tr>
		</thead>
		<tbody>
			<tr>
				<td><code>… is not supported on Knex: … / materialize with toArray() first</code></td>
				<td>Arbitrary <code>aggregateBy</code> folds, <code>reverse()</code> without ordering, chained ops after a client-side set op — run in-memory instead</td>
			</tr>
			<tr>
				<td><code>Join-scoped column … compiled outside a join</code></td>
				<td>Provider bug (scoped <code>__outer/__inner</code> leaked past the join)</td>
			</tr>
			<tr>
				<td><code>Unsupported expression for Knex / String operator … requires a literal</code></td>
				<td>The lambda uses something the SQL lowerer can't express</td>
			</tr>
		</tbody>
	</table>
</div>

<p class="text-sm opacity-70 mt-4">To inspect the SQL without executing it, see <a class="link" href="/knex/sql-lowering">SQL lowering</a> (<code>toSQL()</code> / <code>toQueryPlan()</code>).</p>
<DocsNav
	next={{ href: '/lq/syntax', label: 'LQ syntax' }}
	related={[{ href: '/knex/streaming', label: 'Streaming' }]}
/>
