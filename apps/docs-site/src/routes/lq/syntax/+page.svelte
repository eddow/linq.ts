<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/lq/syntax">LQ DSL</a></li>
		<li>Syntax</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">LQ syntax</h1>
<p class="py-4 opacity-80">
	C#-flavored comprehension with JS operators — the same <code>===</code>, <code>&amp;&amp;</code>, ternaries and method calls you write in lambdas. One <code>from</code> opens the query over a source; <code>let</code> inlines textually, <code>where</code> repeats, one <code>orderby</code>, one terminal <code>select</code>. Every clause desugars to the fluent call you already know — no second execution path. Sources are provider-agnostic: an array, a <code>Set</code>, an in-memory query, or a knex query (<code>provider.from('users')</code>) — the same template compiles to SQL on knex.
</p>

<Code snippet={codeHtml['lq-syntax']} />
<DocsNav
	next={{ href: '/lq/join-group', label: 'Joins & grouping' }}
	related={[{ href: '/lq/expressions', label: 'Expression language' }]}
/>
