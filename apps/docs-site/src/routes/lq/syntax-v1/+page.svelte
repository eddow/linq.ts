<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/lq/syntax-v1">LQ DSL</a></li>
		<li>LQ syntax (v1)</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">LQ syntax (v1)</h1>
<p class="py-4 opacity-80">
	One <code>{'from … in ${src}'}</code> opens the query (exactly one placeholder — the collection itself). <code>let</code> inlines textually, <code>where</code> repeats, one <code>orderby</code>, one terminal <code>select</code>.
</p>

<Code snippet={codeHtml['lq-v1']} />
<DocsNav
	next={{ href: '/lq/join-group', label: 'LQ joins & grouping' }}
	related={[{ href: '/lq/expressions', label: 'Expression language' }]}
/>
