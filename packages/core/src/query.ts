import type { LxValue } from './lx-types'

export type JoinKind = 'inner' | 'left'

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
type Await<Async extends boolean, T> = Async extends true ? Promise<T> : T;
/** Same flavour as the receiver: `QuerySource` when async, `SyncQuerySource` when sync. */
type SameFlavor<Async extends boolean, T> = Async extends true ? QuerySource<T> : SyncQuerySource<T>;

/** Single shape shared by async (`QuerySource`) and sync (`SyncQuerySource`) sequences.
 * `Async=true` awaits terminals; `Async=false` returns values directly.
 * Group inners stay `SyncQuerySource` in both flavours: the selector is compiled (Knex) or run inline (Array), never awaited. */
interface QueryShape<Input, Async extends boolean, Self> {
	where(predicate: (item: Input) => boolean): Self
	whereIndexed(predicate: (item: Input, index: number) => boolean): Self
	select<Output>(selector: (item: Input) => Output): SameFlavor<Async, Output>
	selectIndexed<Output>(selector: (item: Input, index: number) => Output): SameFlavor<Async, Output>
	toArray(): Await<Async, Input[]>
	/** Row-by-row iteration without full buffering (cursor on remote providers). */
	first(predicate?: (item: Input) => boolean): Await<Async, Input>
	firstOrDefault(
		predicate?: ((item: Input) => boolean) | null,
		dft?: Input | null
	): Await<Async, Input | null>
	single(predicate?: (item: Input) => boolean): Await<Async, Input>
	singleOrDefault(
		predicate?: ((item: Input) => boolean) | null,
		dft?: Input | null
	): Await<Async, Input | null>
	last(predicate?: (item: Input) => boolean): Await<Async, Input>
	lastOrDefault(
		predicate?: ((item: Input) => boolean) | null,
		dft?: Input | null
	): Await<Async, Input | null>
	elementAt(index: number): Await<Async, Input>
	elementAtOrDefault(index: number, dft?: Input | null): Await<Async, Input | null>
	any(predicate?: (item: Input) => boolean): Await<Async, boolean>
	all(predicate: (item: Input) => boolean): Await<Async, boolean>
	contains(value: Input): Await<Async, boolean>
	sequenceEqual(other: Self | Input[]): Await<Async, boolean>
	concat(other: Self | Input[]): Self
	union(other: Self | Input[]): Self
	unionBy<Key>(
		other: Self | Input[],
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): Self
	intersect(other: Self | Input[]): Self
	intersectBy<Key>(
		other: Self | Input[],
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): Self
	except(other: Self | Input[]): Self
	exceptBy<Key>(
		other: Self | Input[],
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): Self
	distinctBy<Key>(
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): Self
	reverse(): Self
	append(item: Input): Self
	prepend(item: Input): Self
	skipWhile(predicate: (item: Input) => boolean): Self
	takeWhile(predicate: (item: Input) => boolean): Self
	skipLast(n: number): Self
	takeLast(n: number): Self
	chunk(size: number): SameFlavor<Async, Input[]>
	zip<Other, Result>(
		other: SameFlavor<Async, Other> | Other[],
		selector: (a: Input, b: Other) => Result
	): SameFlavor<Async, Result>
	selectMany<Output>(
		selector: (item: Input) => SameFlavor<Async, Output> | Output[] | Iterable<Output>
	): SameFlavor<Async, Output>
	groupJoin<Inner, Key, Result>(
		inner: SameFlavor<Async, Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, group: SameFlavor<false, Inner>) => Result
	): SameFlavor<Async, Result>
	orderBy(selector: (item: Input) => any): Self
	orderByDescending(selector: (item: Input) => any): Self
	thenBy(selector: (item: Input) => any): Self
	thenByDescending(selector: (item: Input) => any): Self
	skip(n: number): Self
	take(n: number): Self
	distinct(): Self
	join<Inner, Key, Result>(
		inner: SameFlavor<Async, Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, inner: Inner | null) => Result,
		mode?: JoinKind
	): SameFlavor<Async, Result>
	groupBy<Key extends LxValue, Result>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SameFlavor<false, Input>) => Result,
		comparer?: (a: Key, b: Key) => boolean
	): SameFlavor<Async, Result>
	aggregateBy<Key, Acc>(
		keySelector: (item: Input) => Key,
		seed: Acc,
		func: (acc: Acc, item: Input) => Acc,
		comparer?: (a: Key, b: Key) => boolean
	): SameFlavor<Async, { key: Key; value: Acc }>
	defaultIfEmpty(dft?: Input): Self
	order(): Self
	orderDescending(): Self
	countBy<Key>(keySelector: (item: Input) => Key): SameFlavor<Async, { key: Key; count: number }>
	toDictionary<Key, Element = Input>(
		keySelector: (item: Input) => Key,
		elementSelector?: (item: Input) => Element
	): Await<Async, Map<Key, Element>>
	toLookup<Key, Element = Input>(
		keySelector: (item: Input) => Key,
		elementSelector?: (item: Input) => Element
	): Await<Async, Map<Key, Element[]>>
	toHashSet(): Await<Async, Set<Input>>
	toList(): Await<Async, Input[]>
	cast<Output>(fn: (item: Input) => Output): SameFlavor<Async, Output>
	ofType<Output extends Input>(guard: (item: Input) => item is Output): SameFlavor<Async, Output>
	count(predicate?: (item: Input) => boolean): Await<Async, number>
	longCount(predicate?: (item: Input) => boolean): Await<Async, number>
	sum(selector?: (item: Input) => number): Await<Async, number>
	avg(selector?: (item: Input) => number): Await<Async, number>
	average(selector?: (item: Input) => number): Await<Async, number>
	min(selector?: (item: Input) => number): Await<Async, number>
	max(selector?: (item: Input) => number): Await<Async, number>
	minBy<Key>(keySelector: (item: Input) => Key): Await<Async, Input | null>
	maxBy<Key>(keySelector: (item: Input) => Key): Await<Async, Input | null>
	aggregate<Acc>(
		seed: Acc,
		func: (acc: Acc, item: Input) => Acc,
		resultSelector?: (acc: Acc) => any
	): Await<Async, any>
}

export interface QuerySource<Input> extends QueryShape<Input, true, QuerySource<Input>> {
	/** Row-by-row iteration without full buffering (cursor on remote providers). */
	[Symbol.asyncIterator](): AsyncIterator<Input, void, void> | AsyncGenerator<Input, void, void>
}
export interface SyncQuerySource<Input> extends QueryShape<Input, false, SyncQuerySource<Input>> {}
export type Ordering<Input> = { selector: (item: Input) => any; direction: 'asc' | 'desc' }
export function compareBy<Input>(a: Input, b: Input, orders: Ordering<any>[]): number {
	for (const { selector, direction } of orders) {
		const av = selector(a)
		const bv = selector(b)
		const c = av < bv ? -1 : av > bv ? 1 : 0
		if (c !== 0) return direction === 'asc' ? c : -c
	}
	return 0
}
export interface QueryProvider {
	from<Input>(source: any): QuerySource<Input>
	range(start: number, count: number): QuerySource<number>
	repeat<T>(value: T, count: number): QuerySource<T>
	empty<T>(): QuerySource<T>
}
export abstract class BaseQuerySource<Input> implements QuerySource<Input> {
	protected constructor(protected source: any) {}
	get knex(): any {
		return this.source
	}
	abstract where(predicate: (item: Input) => boolean): QuerySource<Input>
	whereIndexed(_predicate: (item: Input, index: number) => boolean): QuerySource<Input> {
		throw new Error('whereIndexed must be implemented by the provider')
	}
	abstract select<Output>(selector: (item: Input) => Output): QuerySource<Output>
	selectIndexed<Output>(_selector: (item: Input, index: number) => Output): QuerySource<Output> {
		throw new Error('selectIndexed must be implemented by the provider')
	}
	abstract toArray(): Promise<Input[]>
	async *[Symbol.asyncIterator](): AsyncGenerator<Input, void, void> {
		for (const row of await this.toArray()) yield row
	}
	abstract first(predicate?: (item: Input) => boolean): Promise<Input>
	async firstOrDefault(
		predicate?: ((item: Input) => boolean) | null,
		dft?: Input | null
	): Promise<Input | null> {
		try {
			return typeof predicate === 'function' ? await this.first(predicate) : await this.first()
		} catch {
			return dft ?? null
		}
	}
	abstract single(predicate?: (item: Input) => boolean): Promise<Input>
	async singleOrDefault(
		predicate?: ((item: Input) => boolean) | null,
		dft?: Input | null
	): Promise<Input | null> {
		try {
			return typeof predicate === 'function' ? await this.single(predicate) : await this.single()
		} catch (e) {
			if (e instanceof InvalidOperationException && e.message.includes('more than one')) throw e
			return dft ?? null
		}
	}
	abstract last(predicate?: (item: Input) => boolean): Promise<Input>
	async lastOrDefault(
		predicate?: ((item: Input) => boolean) | null,
		dft?: Input | null
	): Promise<Input | null> {
		try {
			return typeof predicate === 'function' ? await this.last(predicate) : await this.last()
		} catch {
			return dft ?? null
		}
	}
	abstract elementAt(index: number): Promise<Input>
	async elementAtOrDefault(index: number, dft?: Input | null): Promise<Input | null> {
		try {
			return await this.elementAt(index)
		} catch {
			return dft ?? null
		}
	}
	abstract any(predicate?: (item: Input) => boolean): Promise<boolean>
	abstract all(predicate: (item: Input) => boolean): Promise<boolean>
	abstract contains(value: Input): Promise<boolean>
	abstract sequenceEqual(other: QuerySource<Input> | Input[]): Promise<boolean>
	abstract concat(other: QuerySource<Input> | Input[]): QuerySource<Input>
	abstract union(other: QuerySource<Input> | Input[]): QuerySource<Input>
	unionBy<Key>(
		_other: QuerySource<Input> | Input[],
		_k: (item: Input) => Key,
		_c?: (a: Key, b: Key) => boolean
	): QuerySource<Input> {
		throw new Error('unionBy must be implemented by the provider')
	}
	abstract intersect(other: QuerySource<Input> | Input[]): QuerySource<Input>
	intersectBy<Key>(
		_other: QuerySource<Input> | Input[],
		_k: (item: Input) => Key,
		_c?: (a: Key, b: Key) => boolean
	): QuerySource<Input> {
		throw new Error('intersectBy must be implemented by the provider')
	}
	abstract except(other: QuerySource<Input> | Input[]): QuerySource<Input>
	exceptBy<Key>(
		_other: QuerySource<Input> | Input[],
		_k: (item: Input) => Key,
		_c?: (a: Key, b: Key) => boolean
	): QuerySource<Input> {
		throw new Error('exceptBy must be implemented by the provider')
	}
	distinctBy<Key>(
		_k: (item: Input) => Key,
		_c?: (a: Key, b: Key) => boolean
	): QuerySource<Input> {
		throw new Error('distinctBy must be implemented by the provider')
	}
	reverse(): QuerySource<Input> {
		throw new Error('reverse must be implemented by the provider')
	}
	append(_i: Input): QuerySource<Input> {
		throw new Error('append must be implemented by the provider')
	}
	prepend(_i: Input): QuerySource<Input> {
		throw new Error('prepend must be implemented by the provider')
	}
	skipWhile(_p: (item: Input) => boolean): QuerySource<Input> {
		throw new Error('skipWhile must be implemented by the provider')
	}
	takeWhile(_p: (item: Input) => boolean): QuerySource<Input> {
		throw new Error('takeWhile must be implemented by the provider')
	}
	skipLast(_n: number): QuerySource<Input> {
		throw new Error('skipLast must be implemented by the provider')
	}
	takeLast(_n: number): QuerySource<Input> {
		throw new Error('takeLast must be implemented by the provider')
	}
	chunk(_s: number): QuerySource<Input[]> {
		throw new Error('chunk must be implemented by the provider')
	}
	zip<Other, Result>(
		_o: QuerySource<Other> | Other[],
		_s: (a: Input, b: Other) => Result
	): QuerySource<Result> {
		throw new Error('zip must be implemented by the provider')
	}
	selectMany<Output>(
		_s: (item: Input) => QuerySource<Output> | Output[] | Iterable<Output>
	): QuerySource<Output> {
		throw new Error('selectMany must be implemented by the provider')
	}
	groupJoin<Inner, Key, Result>(
		_a: QuerySource<Inner> | Inner[],
		_b: (item: Input) => Key,
		_c: (item: Inner) => Key,
		_d: (outer: Input, group: SameFlavor<false, Inner>) => Result
	): QuerySource<Result> {
		throw new Error('groupJoin must be implemented by the provider')
	}
	orderBy(selector: (item: Input) => any): QuerySource<Input> {
		return this.orderByInternal(selector, 'asc')
	}
	orderByDescending(selector: (item: Input) => any): QuerySource<Input> {
		return this.orderByInternal(selector, 'desc')
	}
	protected orderByInternal(_s: (item: Input) => any, _d: 'asc' | 'desc'): QuerySource<Input> {
		throw new Error('orderBySomething must be implemented by the provider')
	}
	protected thenByInternal(_s: (item: Input) => any, _d: 'asc' | 'desc'): QuerySource<Input> {
		throw new Error('thenBySomething must be implemented by the provider')
	}
	thenBy(selector: (item: Input) => any): QuerySource<Input> {
		return this.thenByInternal(selector, 'asc')
	}
	thenByDescending(selector: (item: Input) => any): QuerySource<Input> {
		return this.thenByInternal(selector, 'desc')
	}
	abstract skip(n: number): QuerySource<Input>
	abstract take(n: number): QuerySource<Input>
	abstract distinct(): QuerySource<Input>
	abstract join<Inner, Key, Result>(
		inner: QuerySource<Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, inner: Inner | null) => Result,
		mode?: JoinKind
	): QuerySource<Result>
	abstract groupBy<Key extends LxValue, Result>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SameFlavor<false, Input>) => Result
	): QuerySource<Result>
	aggregateBy<Key, Acc>(
		_k: (item: Input) => Key,
		_s: Acc,
		_f: (acc: Acc, item: Input) => Acc,
		_c?: (a: Key, b: Key) => boolean
	): QuerySource<{ key: Key; value: Acc }> {
		throw new Error('aggregateBy must be implemented by the provider')
	}
	defaultIfEmpty(_dft?: Input): QuerySource<Input> {
		throw new Error('defaultIfEmpty must be implemented by the provider')
	}
	order(): QuerySource<Input> {
		return this.orderByInternal((x) => x as unknown as any, 'asc')
	}
	orderDescending(): QuerySource<Input> {
		return this.orderByInternal((x) => x as unknown as any, 'desc')
	}
	countBy<Key>(keySelector: (item: Input) => Key): QuerySource<{ key: Key; count: number }> {
		return this.groupBy(keySelector as (item: Input) => LxValue, (key, g) => ({
			key: key as unknown as Key,
			count: g.count(),
		})) as unknown as QuerySource<{ key: Key; count: number }>
	}
	async toDictionary<Key, Element = Input>(
		keySelector: (item: Input) => Key,
		elementSelector?: (item: Input) => Element
	): Promise<Map<Key, Element>> {
		const rows = await this.toArray()
		const out = new Map<Key, Element>()
		for (const row of rows) out.set(keySelector(row), (elementSelector ? elementSelector(row) : row) as Element)
		return out
	}
	async toLookup<Key, Element = Input>(
		keySelector: (item: Input) => Key,
		elementSelector?: (item: Input) => Element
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
	async toHashSet(): Promise<Set<Input>> {
		const seen = new Set<string>()
		const out = new Set<Input>()
		for (const row of await this.toArray()) {
			const k = stableKey(row)
			if (seen.has(k)) continue
			seen.add(k)
			out.add(row)
		}
		return out
	}
	async toList(): Promise<Input[]> {
		return this.toArray()
	}
	cast<Output>(fn: (item: Input) => Output): QuerySource<Output> {
		return this.select(fn)
	}
	ofType<Output extends Input>(guard: (item: Input) => item is Output): QuerySource<Output> {
		return this.where(guard as (item: Input) => boolean) as unknown as QuerySource<Output>
	}
	average(selector?: (item: Input) => number): Promise<number> {
		return this.avg(selector)
	}
	abstract count(predicate?: (item: Input) => boolean): Promise<number>
	longCount(predicate?: (item: Input) => boolean): Promise<number> {
		return this.count(predicate)
	}
	abstract sum(selector?: (item: Input) => number): Promise<number>
	abstract avg(selector?: (item: Input) => number): Promise<number>
	abstract min(selector?: (item: Input) => number): Promise<number>
	abstract max(selector?: (item: Input) => number): Promise<number>
	minBy<Key>(_k: (item: Input) => Key): Promise<Input | null> {
		throw new Error('minBy must be implemented by the provider')
	}
	maxBy<Key>(_k: (item: Input) => Key): Promise<Input | null> {
		throw new Error('maxBy must be implemented by the provider')
	}
	aggregate<Acc>(
		_s: Acc,
		_f: (acc: Acc, item: Input) => Acc,
		_r?: (acc: Acc) => any
	): Promise<any> {
		throw new Error('aggregate must be implemented by the provider')
	}
}
