<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/editors/vscode">Editors</a></li>
		<li>VSCode extension</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">VSCode extension</h1>
<p class="py-4 opacity-80">
	Install <code>linq-ts.lq</code> from the Marketplace/OpenVSX: TextMate colouring plus semantic tokens for <code>lq</code> templates, including the <code>update</code>/<code>delete</code>/<code>insert</code> write heads (regenerated from the shared grammar — write keywords colour as clauses, member/object-key spellings like <code>u.delete</code> stay properties). Custom tag names work via the <code>lq.tagName</code> setting.
</p>

<Code snippet={codeHtml['editors-vscode']} />
<DocsNav
	next={{ href: '/editors/ts-plugin', label: 'TS Server plugin' }}
	related={[{ href: '/lq/syntax', label: 'LQ syntax' }]}
/>
