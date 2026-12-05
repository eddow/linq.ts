<script lang="ts">
import Code from '#lib/Code.svelte'
import DocsNav from '#lib/DocsNav.svelte'
import { codeHtml } from '#lib/snippets.gen.js'
</script>

<div class="breadcrumbs text-sm">
	<ul>
		<li><a href="/">Home</a></li>
		<li>Installation</li>
	</ul>
</div>

<h1 class="text-4xl font-bold mt-2">Installation</h1>
<p class="py-4 opacity-80">
	Workspace install plus what ships in each package. Copy-paste the workspace flow from the root README — it reads the same here.
</p>

<div class="mt-4">
<Code snippet={codeHtml['install-steps']} />
</div>

<div class="grid md:grid-cols-2 gap-4 mt-6">
	<div class="card bg-base-100 border border-base-200">
		<div class="card-body">
			<h2 class="card-title">What you get</h2>
			<ul class="list-disc list-inside text-sm opacity-80 space-y-1">
				<li><code>packages/core</code> — provider-neutral <code>QuerySource</code> + in-memory roots + CUD command types</li>
				<li><code>packages/knex</code> — SQL provider: <code>KnexQueryProvider</code>, <code>toSQL()</code>, streaming</li>
				<li><code>packages/lq</code> — <code>lq</code> tag + build plugin + editor grammars</li>
				<li><code>apps/editors</code> — VSCode extension + TS Server plugin (never on npm)</li>
			</ul>
		</div>
	</div>
	<div class="card bg-base-100 border border-base-200">
		<div class="card-body">
			<h2 class="card-title">Try the docs live</h2>
<Code snippet={codeHtml['install-dev']} dense />
			<p class="text-sm opacity-70 mt-2">
				Every page here has a <code>+page.v</code> probe arm — the API dispatcher needs a leaf
				<code>.v</code> to claim the URL. Content itself is static: no query executes in SSR.
			</p>
		</div>
	</div>
</div>
<DocsNav
	next={{ href: '/quickstart', label: 'Quickstart' }}
	related={[{ href: '/', label: 'Home' }]}
/>
