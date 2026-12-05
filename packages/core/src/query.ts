import type { LxValue } from './lx-types'

export type JoinKind = 'inner' | 'left'

/**
 * Non-string iterable accepted as an in-memory query root or set-op `other` side.
 * Strings are `Iterable<string>` but ambiguous (chars vs a single row): `from()`
 * rejects them at runtime — `split`/`spread` first. Any other `Iterable`
 * (`Array`, `Set`, generator, `SyncQuerySource`) satisfies this.
 */
export type IterableRoot<Entry> = Iterable<Entry> & { charAt?: never; split?: never }

/** Runtime guard for {@link IterableRoot}: rejects strings, accepts other iterables. */
export function assertIterableRoot<Entry>(source: Iterable<Entry>, op: string): void {
	if (
		typeof source === 'string' ||
		source == null ||
		typeof source[Symbol.iterator] !== 'function'
	) {
		throw new Error(
			`${op}() accepts any non-string Iterable (Array, Set, generator): ` +
				`strings are ambiguous — split/spread them into rows first.`
		)
	}
}

export class InvalidOperationException extends Error {
	constructor(message: string) {
		super(message)
		this.name = 'InvalidOperationException'
	}
}

export function throwEmpty(op: string): never {
	throw new InvalidOperationException(`Sequence contains no elements (${op})`)
}
export function throwMoreThanOne(op: string): never {
	throw new InvalidOperationException(`Sequence contains more than one element (${op})`)
}
export function throwOutOfRange(index: number): never {
	throw new InvalidOperationException(`Index ${index} is out of range (elementAt)`)
}
export function validateIndexArg(name: string, n: number): void {
	if (!Number.isInteger(n) || n < 0) {
		throw new Error(`${name}(n) requires a non-negative integer, got ${n}`)
	}
}
/** JSON with sorted keys: `{b:1,a:2}` and `{a:2,b:1}` hash identically. */
export function stableKey(value: unknown): string {
	if (value === null || typeof value !== 'object') {
		return JSON.stringify(value) ?? 'undefined'
	}
	if (Array.isArray(value)) {
		return `[${value.map(stableKey).join(',')}]`
	}
	const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
		a < b ? -1 : a > b ? 1 : 0
	)
	return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableKey(v)}`).join(',')}}`
}

/** Element accessors mirror C#: throwing variants vs OrDefault (dft ?? null). */
type Await<Async extends boolean, T> = Async extends true ? Promise<T> : T
/** Same flavour as the receiver: `QuerySource` when async, `SyncQuerySource` when sync. */
type SameFlavor<Async extends boolean, T> = Async extends true ? QuerySource<T> : SyncQuerySource<T>

/** Single shape shared by async (`QuerySource`) and sync (`SyncQuerySource`) sequences.
 * `Async=true` awaits terminals; `Async=false` returns values directly.
 * Group inners stay `SyncQuerySource` in both flavours: the selector is compiled (Knex) or run inline (Array), never awaited. */
interface QueryShape<Entry, Async extends boolean, Self> {
	/** Type-only entry witness shared by query and writable sources. */
	readonly entry?: Entry
	where(predicate: (entry: Entry) => boolean): Self
	whereIndexed(predicate: (entry: Entry, index: number) => boolean): Self
	select<Output>(selector: (entry: Entry) => Output): SameFlavor<Async, Output>
	selectIndexed<Output>(
		selector: (entry: Entry, index: number) => Output
	): SameFlavor<Async, Output>
	toArray(): Await<Async, Entry[]>
	/** Row-by-row iteration without full buffering (cursor on remote providers). */
	first(predicate?: (entry: Entry) => boolean): Await<Async, Entry>
	firstOrDefault(
		predicate?: ((entry: Entry) => boolean) | null,
		dft?: Entry | null
	): Await<Async, Entry | null>
	single(predicate?: (entry: Entry) => boolean): Await<Async, Entry>
	singleOrDefault(
		predicate?: ((entry: Entry) => boolean) | null,
		dft?: Entry | null
	): Await<Async, Entry | null>
	last(predicate?: (entry: Entry) => boolean): Await<Async, Entry>
	lastOrDefault(
		predicate?: ((entry: Entry) => boolean) | null,
		dft?: Entry | null
	): Await<Async, Entry | null>
	elementAt(index: number): Await<Async, Entry>
	elementAtOrDefault(index: number, dft?: Entry | null): Await<Async, Entry | null>
	any(predicate?: (entry: Entry) => boolean): Await<Async, boolean>
	all(predicate: (entry: Entry) => boolean): Await<Async, boolean>
	contains(value: Entry): Await<Async, boolean>
	sequenceEqual(other: Self | IterableRoot<Entry>): Await<Async, boolean>
	concat(other: Self | IterableRoot<Entry>): Self
	union(other: Self | IterableRoot<Entry>): Self
	unionBy<Key>(
		other: Self | IterableRoot<Entry>,
		keySelector: (entry: Entry) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): Self
	intersect(other: Self | IterableRoot<Entry>): Self
	intersectBy<Key>(
		other: Self | IterableRoot<Entry>,
		keySelector: (entry: Entry) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): Self
	except(other: Self | IterableRoot<Entry>): Self
	exceptBy<Key>(
		other: Self | IterableRoot<Entry>,
		keySelector: (entry: Entry) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): Self
	distinctBy<Key>(keySelector: (entry: Entry) => Key, comparer?: (a: Key, b: Key) => boolean): Self
	reverse(): Self
	append(entry: Entry): Self
	prepend(entry: Entry): Self
	skipWhile(predicate: (entry: Entry) => boolean): Self
	takeWhile(predicate: (entry: Entry) => boolean): Self
	skipLast(n: number): Self
	takeLast(n: number): Self
	chunk(size: number): SameFlavor<Async, Entry[]>
	zip<Other, Result>(
		other: SameFlavor<Async, Other> | IterableRoot<Other>,
		selector: (a: Entry, b: Other) => Result
	): SameFlavor<Async, Result>
	selectMany<Output>(
		selector: (entry: Entry) => SameFlavor<Async, Output> | Output[] | Iterable<Output>
	): SameFlavor<Async, Output>
	groupJoin<Inner, Key, Result>(
		inner: SameFlavor<Async, Inner> | IterableRoot<Inner>,
		outerKey: (entry: Entry) => Key,
		innerKey: (inner: Inner) => Key,
		result: (outer: Entry, group: SameFlavor<false, Inner>) => Result
	): SameFlavor<Async, Result>
	orderBy(selector: (entry: Entry) => any): Self
	orderByDescending(selector: (entry: Entry) => any): Self
	thenBy(selector: (entry: Entry) => any): Self
	thenByDescending(selector: (entry: Entry) => any): Self
	skip(n: number): Self
	take(n: number): Self
	distinct(): Self
	join<Inner, Key, Result>(
		inner: SameFlavor<Async, Inner> | IterableRoot<Inner>,
		outerKey: (entry: Entry) => Key,
		innerKey: (inner: Inner) => Key,
		result: (outer: Entry, inner: Inner | null) => Result,
		mode?: JoinKind
	): SameFlavor<Async, Result>
	groupBy<Key extends LxValue, Result>(
		keySelector: (entry: Entry) => Key,
		resultSelector: (key: Key, entries: SameFlavor<false, Entry>) => Result,
		comparer?: (a: Key, b: Key) => boolean
	): SameFlavor<Async, Result>
	aggregateBy<Key, Acc>(
		keySelector: (entry: Entry) => Key,
		seed: Acc,
		func: (acc: Acc, entry: Entry) => Acc,
		comparer?: (a: Key, b: Key) => boolean
	): SameFlavor<Async, { key: Key; value: Acc }>
	defaultIfEmpty(dft?: Entry): Self
	order(): Self
	orderDescending(): Self
	countBy<Key>(keySelector: (entry: Entry) => Key): SameFlavor<Async, { key: Key; count: number }>
	toDictionary<Key, Element = Entry>(
		keySelector: (entry: Entry) => Key,
		elementSelector?: (entry: Entry) => Element
	): Await<Async, Map<Key, Element>>
	toLookup<Key, Element = Entry>(
		keySelector: (entry: Entry) => Key,
		elementSelector?: (entry: Entry) => Element
	): Await<Async, Map<Key, Element[]>>
	toHashSet(): Await<Async, Set<Entry>>
	toList(): Await<Async, Entry[]>
	cast<Output>(fn: (entry: Entry) => Output): SameFlavor<Async, Output>
	ofType<Output extends Entry>(guard: (entry: Entry) => entry is Output): SameFlavor<Async, Output>
	count(predicate?: (entry: Entry) => boolean): Await<Async, number>
	longCount(predicate?: (entry: Entry) => boolean): Await<Async, number>
	sum(selector?: (entry: Entry) => number): Await<Async, number>
	avg(selector?: (entry: Entry) => number): Await<Async, number>
	average(selector?: (entry: Entry) => number): Await<Async, number>
	min(selector?: (entry: Entry) => number): Await<Async, number>
	max(selector?: (entry: Entry) => number): Await<Async, number>
	minBy<Key>(keySelector: (entry: Entry) => Key): Await<Async, Entry | null>
	maxBy<Key>(keySelector: (entry: Entry) => Key): Await<Async, Entry | null>
	aggregate<Acc>(
		seed: Acc,
		func: (acc: Acc, entry: Entry) => Acc,
		resultSelector?: (acc: Acc) => any
	): Await<Async, any>
}
export type EntryOf<Source extends { readonly entry?: unknown }> = Exclude<
	Source['entry'],
	undefined
>

export interface QuerySource<Entry> extends QueryShape<Entry, true, QuerySource<Entry>> {
	/** Row-by-row iteration without full buffering (cursor on remote providers). */
	[Symbol.asyncIterator](): AsyncIterator<Entry, void, void> | AsyncGenerator<Entry, void, void>
}
export interface SyncQuerySource<Entry> extends QueryShape<Entry, false, SyncQuerySource<Entry>> {}
export type Ordering<Entry> = { selector: (entry: Entry) => any; direction: 'asc' | 'desc' }
export function compareBy<Entry>(a: Entry, b: Entry, orders: Ordering<any>[]): number {
	for (const { selector, direction } of orders) {
		const av = selector(a)
		const bv = selector(b)
		const c = av < bv ? -1 : av > bv ? 1 : 0
		if (c !== 0) return direction === 'asc' ? c : -c
	}
	return 0
}
export interface QueryProvider {
	/**
	 * Provider entry point. The parameter is `never` so each provider narrows
	 * it: the in-memory provider accepts any {@link IterableRoot} (Array, Set,
	 * generator — never `string`); table-bound providers (Knex) take a table
	 * name. Method bivariance keeps both assignable here.
	 */
	from<Entry>(source: never): QuerySource<Entry>
	range(start: number, count: number): QuerySource<number>
	repeat<T>(value: T, count: number): QuerySource<T>
	empty<T>(): QuerySource<T>
}
export abstract class AQuerySource<Entry> implements QuerySource<Entry> {
	protected constructor(protected source: any) {}
	get knex(): any {
		return this.source
	}
	abstract where(predicate: (entry: Entry) => boolean): QuerySource<Entry>
	whereIndexed(_predicate: (entry: Entry, index: number) => boolean): QuerySource<Entry> {
		throw new Error('whereIndexed must be implemented by the provider')
	}
	abstract select<Output>(selector: (entry: Entry) => Output): QuerySource<Output>
	selectIndexed<Output>(_selector: (entry: Entry, index: number) => Output): QuerySource<Output> {
		throw new Error('selectIndexed must be implemented by the provider')
	}
	abstract toArray(): Promise<Entry[]>
	async *[Symbol.asyncIterator](): AsyncGenerator<Entry, void, void> {
		for (const row of await this.toArray()) yield row
	}
	abstract first(predicate?: (entry: Entry) => boolean): Promise<Entry>
	async firstOrDefault(
		predicate?: ((entry: Entry) => boolean) | null,
		dft?: Entry | null
	): Promise<Entry | null> {
		try {
			return typeof predicate === 'function' ? await this.first(predicate) : await this.first()
		} catch {
			return dft ?? null
		}
	}
	abstract single(predicate?: (entry: Entry) => boolean): Promise<Entry>
	async singleOrDefault(
		predicate?: ((entry: Entry) => boolean) | null,
		dft?: Entry | null
	): Promise<Entry | null> {
		try {
			return typeof predicate === 'function' ? await this.single(predicate) : await this.single()
		} catch (e) {
			if (e instanceof InvalidOperationException && e.message.includes('more than one')) throw e
			return dft ?? null
		}
	}
	abstract last(predicate?: (entry: Entry) => boolean): Promise<Entry>
	async lastOrDefault(
		predicate?: ((entry: Entry) => boolean) | null,
		dft?: Entry | null
	): Promise<Entry | null> {
		try {
			return typeof predicate === 'function' ? await this.last(predicate) : await this.last()
		} catch {
			return dft ?? null
		}
	}
	abstract elementAt(index: number): Promise<Entry>
	async elementAtOrDefault(index: number, dft?: Entry | null): Promise<Entry | null> {
		try {
			return await this.elementAt(index)
		} catch {
			return dft ?? null
		}
	}
	abstract any(predicate?: (entry: Entry) => boolean): Promise<boolean>
	abstract all(predicate: (entry: Entry) => boolean): Promise<boolean>
	abstract contains(value: Entry): Promise<boolean>
	abstract sequenceEqual(other: QuerySource<Entry> | IterableRoot<Entry>): Promise<boolean>
	abstract concat(other: QuerySource<Entry> | IterableRoot<Entry>): QuerySource<Entry>
	abstract union(other: QuerySource<Entry> | IterableRoot<Entry>): QuerySource<Entry>
	unionBy<Key>(
		_other: QuerySource<Entry> | IterableRoot<Entry>,
		_k: (entry: Entry) => Key,
		_c?: (a: Key, b: Key) => boolean
	): QuerySource<Entry> {
		throw new Error('unionBy must be implemented by the provider')
	}
	abstract intersect(other: QuerySource<Entry> | IterableRoot<Entry>): QuerySource<Entry>
	intersectBy<Key>(
		_other: QuerySource<Entry> | IterableRoot<Entry>,
		_k: (entry: Entry) => Key,
		_c?: (a: Key, b: Key) => boolean
	): QuerySource<Entry> {
		throw new Error('intersectBy must be implemented by the provider')
	}
	abstract except(other: QuerySource<Entry> | IterableRoot<Entry>): QuerySource<Entry>
	exceptBy<Key>(
		_other: QuerySource<Entry> | IterableRoot<Entry>,
		_k: (entry: Entry) => Key,
		_c?: (a: Key, b: Key) => boolean
	): QuerySource<Entry> {
		throw new Error('exceptBy must be implemented by the provider')
	}
	distinctBy<Key>(_k: (entry: Entry) => Key, _c?: (a: Key, b: Key) => boolean): QuerySource<Entry> {
		throw new Error('distinctBy must be implemented by the provider')
	}
	reverse(): QuerySource<Entry> {
		throw new Error('reverse must be implemented by the provider')
	}
	append(_entry: Entry): QuerySource<Entry> {
		throw new Error('append must be implemented by the provider')
	}
	prepend(_entry: Entry): QuerySource<Entry> {
		throw new Error('prepend must be implemented by the provider')
	}
	skipWhile(_p: (entry: Entry) => boolean): QuerySource<Entry> {
		throw new Error('skipWhile must be implemented by the provider')
	}
	takeWhile(_p: (entry: Entry) => boolean): QuerySource<Entry> {
		throw new Error('takeWhile must be implemented by the provider')
	}
	skipLast(_n: number): QuerySource<Entry> {
		throw new Error('skipLast must be implemented by the provider')
	}
	takeLast(_n: number): QuerySource<Entry> {
		throw new Error('takeLast must be implemented by the provider')
	}
	chunk(_s: number): QuerySource<Entry[]> {
		throw new Error('chunk must be implemented by the provider')
	}
	zip<Other, Result>(
		_o: QuerySource<Other> | IterableRoot<Other>,
		_s: (a: Entry, b: Other) => Result
	): QuerySource<Result> {
		throw new Error('zip must be implemented by the provider')
	}
	selectMany<Output>(
		_s: (entry: Entry) => QuerySource<Output> | Output[] | Iterable<Output>
	): QuerySource<Output> {
		throw new Error('selectMany must be implemented by the provider')
	}
	groupJoin<Inner, Key, Result>(
		_a: QuerySource<Inner> | IterableRoot<Inner>,
		_b: (entry: Entry) => Key,
		_c: (inner: Inner) => Key,
		_d: (outer: Entry, group: SameFlavor<false, Inner>) => Result
	): QuerySource<Result> {
		throw new Error('groupJoin must be implemented by the provider')
	}
	orderBy(selector: (entry: Entry) => any): QuerySource<Entry> {
		return this.orderByInternal(selector, 'asc')
	}
	orderByDescending(selector: (entry: Entry) => any): QuerySource<Entry> {
		return this.orderByInternal(selector, 'desc')
	}
	protected orderByInternal(_s: (entry: Entry) => any, _d: 'asc' | 'desc'): QuerySource<Entry> {
		throw new Error('orderBySomething must be implemented by the provider')
	}
	protected thenByInternal(_s: (entry: Entry) => any, _d: 'asc' | 'desc'): QuerySource<Entry> {
		throw new Error('thenBySomething must be implemented by the provider')
	}
	thenBy(selector: (entry: Entry) => any): QuerySource<Entry> {
		return this.thenByInternal(selector, 'asc')
	}
	thenByDescending(selector: (entry: Entry) => any): QuerySource<Entry> {
		return this.thenByInternal(selector, 'desc')
	}
	abstract skip(n: number): QuerySource<Entry>
	abstract take(n: number): QuerySource<Entry>
	abstract distinct(): QuerySource<Entry>
	abstract join<Inner, Key, Result>(
		inner: QuerySource<Inner> | IterableRoot<Inner>,
		outerKey: (entry: Entry) => Key,
		innerKey: (inner: Inner) => Key,
		result: (outer: Entry, inner: Inner | null) => Result,
		mode?: JoinKind
	): QuerySource<Result>
	abstract groupBy<Key extends LxValue, Result>(
		keySelector: (entry: Entry) => Key,
		resultSelector: (key: Key, entries: SameFlavor<false, Entry>) => Result
	): QuerySource<Result>
	aggregateBy<Key, Acc>(
		_k: (entry: Entry) => Key,
		_s: Acc,
		_f: (acc: Acc, entry: Entry) => Acc,
		_c?: (a: Key, b: Key) => boolean
	): QuerySource<{ key: Key; value: Acc }> {
		throw new Error('aggregateBy must be implemented by the provider')
	}
	defaultIfEmpty(_dft?: Entry): QuerySource<Entry> {
		throw new Error('defaultIfEmpty must be implemented by the provider')
	}
	order(): QuerySource<Entry> {
		return this.orderByInternal((x) => x as unknown as any, 'asc')
	}
	orderDescending(): QuerySource<Entry> {
		return this.orderByInternal((x) => x as unknown as any, 'desc')
	}
	countBy<Key>(keySelector: (entry: Entry) => Key): QuerySource<{ key: Key; count: number }> {
		return this.groupBy(keySelector as (entry: Entry) => LxValue, (key, g) => ({
			key: key as unknown as Key,
			count: g.count(),
		})) as unknown as QuerySource<{ key: Key; count: number }>
	}
	async toDictionary<Key, Element = Entry>(
		keySelector: (entry: Entry) => Key,
		elementSelector?: (entry: Entry) => Element
	): Promise<Map<Key, Element>> {
		const rows = await this.toArray()
		const out = new Map<Key, Element>()
		for (const row of rows)
			out.set(keySelector(row), (elementSelector ? elementSelector(row) : row) as Element)
		return out
	}
	async toLookup<Key, Element = Entry>(
		keySelector: (entry: Entry) => Key,
		elementSelector?: (entry: Entry) => Element
	): Promise<Map<Key, Element[]>> {
		const rows = await this.toArray()
		const out = new Map<Key, Element[]>()
		for (const row of rows) {
			const k = keySelector(row)
			const v = (elementSelector ? elementSelector(row) : row) as Element
			const g = out.get(k)
			if (g) g.push(v)
			else out.set(k, [v])
		}
		return out
	}
	async toHashSet(): Promise<Set<Entry>> {
		const seen = new Set<string>()
		const out = new Set<Entry>()
		for (const row of await this.toArray()) {
			const k = stableKey(row)
			if (seen.has(k)) continue
			seen.add(k)
			out.add(row)
		}
		return out
	}
	async toList(): Promise<Entry[]> {
		return this.toArray()
	}
	cast<Output>(fn: (entry: Entry) => Output): QuerySource<Output> {
		return this.select(fn)
	}
	ofType<Output extends Entry>(guard: (entry: Entry) => entry is Output): QuerySource<Output> {
		return this.where(guard as (entry: Entry) => boolean) as unknown as QuerySource<Output>
	}
	average(selector?: (entry: Entry) => number): Promise<number> {
		return this.avg(selector)
	}
	abstract count(predicate?: (entry: Entry) => boolean): Promise<number>
	longCount(predicate?: (entry: Entry) => boolean): Promise<number> {
		return this.count(predicate)
	}
	abstract sum(selector?: (entry: Entry) => number): Promise<number>
	abstract avg(selector?: (entry: Entry) => number): Promise<number>
	abstract min(selector?: (entry: Entry) => number): Promise<number>
	abstract max(selector?: (entry: Entry) => number): Promise<number>
	minBy<Key>(_k: (entry: Entry) => Key): Promise<Entry | null> {
		throw new Error('minBy must be implemented by the provider')
	}
	maxBy<Key>(_k: (entry: Entry) => Key): Promise<Entry | null> {
		throw new Error('maxBy must be implemented by the provider')
	}
	aggregate<Acc>(
		_s: Acc,
		_f: (acc: Acc, entry: Entry) => Acc,
		_r?: (acc: Acc) => any
	): Promise<any> {
		throw new Error('aggregate must be implemented by the provider')
	}
}
