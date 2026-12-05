<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li><a href="/cud-engines">CUD engines</a></li>
		<li>direct</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">direct engine</h1>
<p class="py-4 opacity-80">
	Method-style writes on writable roots. Mount it on a provider; the provider's <code>from()</code> / <code>table()</code> roots then expose one method per write command. Every command has a <code>*Get</code> twin — same mutation, but returning the affected row snapshots instead of a count, for when the caller needs to see what was written (post-images for <code>insert</code>/<code>update</code>/<code>upsert</code>, pre-images for <code>delete</code>). Reads are untouched — if linq is used read-only, skip this section.
</p>

<div class="mt-2">
<Code snippet={codeHtml['direct-setup']} />
</div>

<h2 class="text-2xl font-bold mt-8">insert</h2>
<div class="mt-2">
<Code snippet={codeHtml['direct-insert']} />
</div>

<h2 class="text-2xl font-bold mt-8">update</h2>
<div class="mt-2">
<Code snippet={codeHtml['direct-update']} />
</div>
<p class="text-sm opacity-70 mt-2">An object <code>match</code> with no defined fields selects the whole table and throws unless you pass <code>allowFullTable: true</code>. <code>expected: 'one'</code> rejects zero or multiple matches before mutating.</p>

<h2 class="text-2xl font-bold mt-8">delete</h2>
<div class="mt-2">
<Code snippet={codeHtml['direct-delete']} />
</div>

<h2 class="text-2xl font-bold mt-8">upsert</h2>
<div class="mt-2">
<Code snippet={codeHtml['direct-upsert']} />
</div>

<h2 class="text-2xl font-bold mt-8">mergeFrom</h2>
<p class="text-sm opacity-70 mt-2">Upsert driven by a source query: each source row is paired 1:1 with a target row via <code>match(target, source)</code>. Duplicate pairings (two sources for one target, or one source for two targets) throw before anything mutates — on failure the target is untouched.</p>
<div class="mt-2">
<Code snippet={codeHtml['direct-merge']} />
</div>
<p class="opacity-80 mt-4">
	<code>whenMatched</code>, <code>whenNotMatched</code>, or both must be provided — omitting both throws. An unspecified side is simply ignored, not an error.
</p>
<ul class="list-disc list-inside opacity-80 space-y-1 mt-2 text-sm">
	<li><code>whenMatched(target, source)</code> — returns the patch applied to the matched target row (only the returned properties are overwritten; both callbacks receive row snapshots, so mutating their arguments cannot corrupt stored rows).</li>
	<li><code>whenNotMatched(source)</code> — returns the full row inserted for an unmatched source row.</li>
</ul>
<DocsNav
	next={{ href: '/knex/provider', label: 'Provider setup' }}
	related={[{ href: '/cud-engines', label: 'CUD engines' }]}
/>
