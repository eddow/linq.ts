/**
 * Source of truth for every highlighted code block on the docs-site.
 *
 * Each entry: `{ code, lang }`. `scripts/highlight-code.mjs` imports this
 * file, runs shiki at build time, and writes `snippets.gen.ts` with the
 * highlighted HTML. Pages render via `<Code snippet={codeHtml.key} />`.
 */
export interface SnippetSource {
	code: string
	lang: 'ts' | 'bash' | 'json'
}

export const snippets: Record<string, SnippetSource> = {
	'home-install': {
		lang: 'bash',
		code: `pnpm install
# workspace root: installs every package + app
pnpm build      # build all packages
pnpm --filter docs-site dev  # docs at http://localhost:5174`,
	},
	'install-steps': {
		lang: 'bash',
		code: `pnpm install
pnpm build
pnpm test       # mocha: packages + apps tests
pnpm check      # check:imports + check:publish + check:grammars`,
	},
	'install-dev': {
		lang: 'bash',
		code: `pnpm --filter docs-site dev    # this site
# open http://localhost:5174`,
	},
	'quickstart-mem': {
		lang: 'ts',
		code: `import { from } from '@linq.ts/core'

// in-memory
const names = await from(users)
	.where((u) => u.age > 25)
	.orderBy((u) => u.age)
	.select((u) => u.name)
	.toArray()
// ['Bob', 'David']`,
	},
	'quickstart-sql': {
		lang: 'ts',
		code: `import knex from 'knex'
import { KnexQueryProvider } from '@linq.ts/knex'

const db = knex({ client: 'sqlite3', connection: { filename: ':memory:' } })
const provider = new KnexQueryProvider(db)

// same shape, compiled to parameterized SQL
const rows = await provider
	.from<User>('users')
	.where((u) => u.age > 25)
	.select((u) => ({ name: u.name, age: u.age }))
	.toArray()`,
	},
	'quickstart-lq': {
		lang: 'ts',
		code: `import { lq } from '@linq.ts/lq'

// comprehension DSL desugars to where/select/orderBy
const rows = await lq<User>
	from u in USERS
	where u.age > 25
	orderby u.age
	select u.name
.toArray()`,
	},
	'quickstart-page': {
		lang: 'ts',
		code: `import { from, range } from '@linq.ts/core'

// filtering + projection + paging + aggregates
const page = await from(users)
	.where((u) => u.department === 'IT')
	.orderBy((u) => u.age)
	.skip(10)
	.take(10)
	.select((u) => ({ name: u.name, age: u.age }))
	.toArray()

const n = range(1, 10).sum() // 55`,
	},
	'quickstart-deferred': {
		lang: 'ts',
		code: `const q = provider.from<User>('users').where((u) => u.age > 25).take(10)
q.toSQL() // { sql, bindings } -- no query executed
await q.toArray() // executes
for await (const row of q) { /* cursor streaming, no full buffering */ }`,
	},
	'core-filter': {
		lang: 'ts',
		code: `const adults = await from(users)
	.where((u) => u.age >= 18)
	.toArray()

const firstAlice = from(users).first((u) => u.name === 'Alice')
const maybe = from(users).firstOrDefault((u) => u.age > 99) // null, no throw

const hasAdmins = await from(users).any((u) => u.role === 'admin')`,
	},
	'core-projection': {
		lang: 'ts',
		code: `const names = await from(users)
	.select((u) => u.name)
	.toArray()

const cards = await from(users)
	.select((u) => ({ name: u.name, age: u.age }))
	.toArray()

// value-equality: distinct compares by stableKey, not reference
const uniq = await from(rows).distinct().toArray()`,
	},
	'core-ordering': {
		lang: 'ts',
		code: `const page = await from(users)
	.orderBy((u) => u.age)
	.thenByDescending((u) => u.name)
	.skip(10)
	.take(10)
	.toArray()`,
	},
	'core-join': {
		lang: 'ts',
		code: `const rows = await from(users)
	.join(
		from(depts),
		(u) => u.deptId,
		(d) => d.id,
		(u, d) => ({ user: u.name, dept: d.name }),
	)
	.toArray()`,
	},
	'core-setops': {
		lang: 'ts',
		code: `// union / intersect / except (+ *By keyed variants), concat, distinct
const merged = await from(a).union(from(b)).toArray()
const common = await from(a).intersect(from(b)).toArray()
const onlyA = await from(a).except(from(b)).toArray()

// keyed: first row per key wins
const deduped = await from(rows).distinctBy((r) => r.email).toArray()`,
	},
	'core-agg': {
		lang: 'ts',
		code: `const total = from(users).sum((u) => u.age)
const n = await from(users).count()
const avgAge = await from(users).average((u) => u.age)

// grouped: one row per key with aggregates
const byDept = await from(users)
	.groupBy((u) => u.department)
	.select((g) => ({ dept: g.key, n: g.count(), avg: g.average((u) => u.age) }))
	.toArray()`,
	},
	'core-cud': {
		lang: 'ts',
		code: `await provider.execute(target, { kind: 'insert', rows: [{ id: 5, name: 'Eve' }] })
await provider.execute(target, { kind: 'update', match: { department: 'HR' }, patch: { age: 26 } })
await provider.execute(target, { kind: 'delete', match: (u) => u.age < 18 })
await provider.execute(target, {
	kind: 'upsert', match: { id: 1 }, insert: { id: 1, name: 'A' }, patch: { name: 'A2' },
})`,
	},
	'knex-provider': {
		lang: 'ts',
		code: `import knex from 'knex'
import { KnexQueryProvider } from '@linq.ts/knex'

const db = knex({ client: 'sqlite3', connection: { filename: ':memory:' } })
const provider = new KnexQueryProvider(db)

// DB-side roots; range/repeat/empty compile to recursive CTEs
const rows = await provider
	.from<User>('users')
	.where((u) => u.age > 25)
	.orderBy((u) => u.age)
	.select((u) => ({ name: u.name, age: u.age }))
	.toArray()`,
	},
	'knex-sql': {
		lang: 'ts',
		code: `// deferred: inspect without executing (executedQueries stays empty)
const q = provider.from<User>('users').where((u) => u.age > 25).take(10)
q.toSQL() // { sql, bindings }
q.toQueryPlan() // [ { sql, bindings } ] -- single statement today`,
	},
	'knex-stream': {
		lang: 'ts',
		code: `// cursor streaming: never buffers the full set
for await (const row of q) { /* ... */ }

// statement budgets: one composed query maps to one statement`,
	},
	'knex-cud': {
		lang: 'ts',
		code: `// writes: table() roots carry the table handle; views stay read-only
const users = provider.table<User>('users')
await provider.execute(users, { kind: 'insert', rows: [{ name: 'Ada', age: 36 }] })
await provider.execute(users, { kind: 'update', match: { name: 'Ada' }, patch: { age: 37 } })
await provider.executeReturning(users, { kind: 'delete', match: (u) => u.age < 18 })

const trx = await provider.beginTransaction()
await trx.execute(users, { kind: 'insert', rows: [{ name: 'Bo', age: 41 }] })
await trx.commit() // or await trx.rollback()`,
	},
	'lq-v1': {
		lang: 'ts',
		code: `import { lq } from '@linq.ts/lq'

const rows = await lq
	from u in USERS
	where u.age > MIN
	orderby u.age descending
	select { name: u.name, age: u.age }
.toArray()`,
	},
	'lq-group': {
		lang: 'ts',
		code: `// joins + grouping
const deptCounts = await lq
	from u in USERS
	join d in DEPTS on u.deptId equals d.id
	group u by d.name into g
	select { dept: g.key, n: g.count() }
.toArray()`,
	},
	'lq-expr': {
		lang: 'ts',
		code: `// string ops, group aggregates, Math helpers all compile
const rows = await lq
	from u in USERS
	where u.name.startsWith('A')
	select u.name
.toArray()`,
	},
	'lq-plugin': {
		lang: 'ts',
		code: `import { lqPlugin } from '@linq.ts/lq/plugin'

// vite: fail builds on invalid templates, or compile analyzable ones
// to from(...).where(...).select(...) method chains
export default {
	plugins: [lqPlugin({ mode: 'compile' })],
}`,
	},
	'lq-grammar': {
		lang: 'ts',
		code: `import { getTextMateGrammar, getMonarchDef } from '@linq.ts/lq/grammars'

// pure builders from grammar-def.ts (single source of truth)
const tm = getTextMateGrammar() // VSCode highlighting
const monarch = getMonarchDef() // Monaco editor`,
	},
	'editors-vscode': {
		lang: 'bash',
		code: `# regenerate + verify the packed extension dir
pnpm --filter @linq.ts/lq-editors emit:vscode
pnpm check:grammars

# pack + install dry-run (vsix lands in gitignored dist/)
pnpm --filter @linq.ts/lq-editors pack:vsix`,
	},
	'editors-tsplugin': {
		lang: 'json',
		code: `{
	"compilerOptions": {
		"plugins": [{ "name": "@linq.ts/lq-editors", "tagName": "lq" }]
	}
}`,
	},
}
