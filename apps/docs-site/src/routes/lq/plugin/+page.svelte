<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/lq/syntax">LQ DSL</a></li>
		<li>Build plugin</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Build plugin</h1>
<p class="py-4 opacity-80">
	<code>lq</code> templates always parse at runtime — so strings keep working with zero setup. The build plugin (<code>@linq.ts/lq/plugin</code>, node-only) parses them earlier instead: in <code>validate-only</code> (default) it fails the build with the same clause-index diagnostics the runtime tag would throw; in <code>compile</code> mode it additionally rewrites statically analyzable templates to <code>from(...).where(...).select(...)</code> chains (compiled templates no longer import <code>lq</code> — check the emitted diff), leaving the rest on the runtime tag so nothing diverges. Both modes run the same parser as the runtime tag, so a template that validates also compiles and vice versa — diagnostics never drift between build and browser. Unanalyzable templates are left on the runtime tag untouched rather than half-compiled, so compile mode can never diverge from what the runtime would do.
</p>

<Code snippet={codeHtml['lq-plugin']} />
<DocsNav
	next={{ href: '/editors/vscode', label: 'VSCode extension' }}
	related={[{ href: '/editors/ts-plugin', label: 'TS Server plugin' }]}
/>
