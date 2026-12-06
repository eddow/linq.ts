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
	<code>lq</code> templates always parse at runtime — so strings keep working with zero setup. The build plugin (<code>@linq.ts/lq/plugin</code>, node-only) parses them earlier instead: in <code>validate-only</code> (default) it fails the build with the same clause-index diagnostics the runtime tag would throw, including write templates (<code>update</code>/<code>delete</code>/<code>insert</code> heads validate through the shared write path with the same diagnostics); in <code>compile</code> mode it additionally rewrites statically analyzable templates to <code>from(...).where(...).select(...)</code> chains for reads and single-evaluation <code>constructLqWrite({'{'}…{'}'})</code> calls (from <code>@linq.ts/lq</code>) for writes — each referenced placeholder expression is evaluated once at construction, fragment lambdas stay deferred, and the same source guards run at construction and execution, so compiled writes execute once and match the runtime tag. Unanalyzable templates are left on the runtime tag untouched rather than half-compiled, so compile mode can never diverge from what the runtime would do.
</p>

<Code snippet={codeHtml['lq-plugin']} />
<DocsNav
	next={{ href: '/editors/vscode', label: 'VSCode extension' }}
	related={[{ href: '/editors/ts-plugin', label: 'TS Server plugin' }]}
/>
