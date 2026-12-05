<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/lq/syntax-v1">LQ DSL</a></li>
		<li>Expression language</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Expression language</h1>
<p class="py-4 opacity-80">
	Fragments are the <code>linq</code> JS-compatible surface (acorn <code>ecmaVersion: 2020</code>): comparisons, arithmetic, string ops, group aggregates via <code>entries.*</code>, <code>Math.*</code>. Collection spots consume placeholders structurally; value spots lower to inline JSON literals (primitives only).
</p>

<Code snippet={codeHtml['lq-expr']} />
<DocsNav
	next={{ href: '/lq/plugin', label: 'Build plugin' }}
	related={[{ href: '/lq/plugin', label: 'Build plugin' }]}
/>
