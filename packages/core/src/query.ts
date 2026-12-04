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
export interface QuerySource<Input> {
	where(predicate: (item: Input) => boolean): QuerySource<Input>
	whereIndexed(predicate: (item: Input, index: number) => boolean): QuerySource<Input>
	select<Output>(selector: (item: Input) => Output): QuerySource<Output>
	selectIndexed<Output>(selector: (item: Input, index: number) => Output): QuerySource<Output>
	toArray(): Promise<Input[]>
	/** Row-by-row iteration without full buffering (cursor on remote providers). */
	[Symbol.asyncIterator](): AsyncIterator<Input, void, void> | AsyncGenerator<Input, void, void>
	first(predicate?: (item: Input) => boolean): Promise<Input>
	firstOrDefault(
		predicate?: ((item: Input) => boolean) | null,
		dft?: Input | null
	): Promise<Input | null>
	single(predicate?: (item: Input) => boolean): Promise<Input>
	singleOrDefault(
		predicate?: ((item: Input) => boolean) | null,
		dft?: Input | null
	): Promise<Input | null>
	last(predicate?: (item: Input) => boolean): Promise<Input>
	lastOrDefault(
		predicate?: ((item: Input) => boolean) | null,
		dft?: Input | null
	): Promise<Input | null>
	elementAt(index: number): Promise<Input>
	elementAtOrDefault(index: number, dft?: Input | null): Promise<Input | null>
	any(predicate?: (item: Input) => boolean): Promise<boolean>
	all(predicate: (item: Input) => boolean): Promise<boolean>
	contains(value: Input): Promise<boolean>
	sequenceEqual(other: QuerySource<Input> | Input[]): Promise<boolean>
	concat(other: QuerySource<Input> | Input[]): QuerySource<Input>
	union(other: QuerySource<Input> | Input[]): QuerySource<Input>
	unionBy<Key>(
		other: QuerySource<Input> | Input[],
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): QuerySource<Input>
	intersect(other: QuerySource<Input> | Input[]): QuerySource<Input>
	intersectBy<Key>(
		other: QuerySource<Input> | Input[],
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): QuerySource<Input>
	except(other: QuerySource<Input> | Input[]): QuerySource<Input>
	exceptBy<Key>(
		other: QuerySource<Input> | Input[],
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): QuerySource<Input>
	distinctBy<Key>(
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): QuerySource<Input>
	reverse(): QuerySource<Input>
	append(item: Input): QuerySource<Input>
	prepend(item: Input): QuerySource<Input>
	skipWhile(predicate: (item: Input) => boolean): QuerySource<Input>
	takeWhile(predicate: (item: Input) => boolean): QuerySource<Input>
	skipLast(n: number): QuerySource<Input>
	takeLast(n: number): QuerySource<Input>
	chunk(size: number): QuerySource<Input[]>
	zip<Other, Result>(
		other: QuerySource<Other> | Other[],
		selector: (a: Input, b: Other) => Result
	): QuerySource<Result>
	selectMany<Output>(
		selector: (item: Input) => QuerySource<Output> | Output[] | Iterable<Output>
	): QuerySource<Output>
	groupJoin<Inner, Key, Result>(
		inner: QuerySource<Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, group: SubQuerySource<Inner>) => Result
	): QuerySource<Result>
	orderBy(selector: (item: Input) => any): QuerySource<Input>
	orderByDescending(selector: (item: Input) => any): QuerySource<Input>
	thenBy(selector: (item: Input) => any): QuerySource<Input>
	thenByDescending(selector: (item: Input) => any): QuerySource<Input>
	skip(n: number): QuerySource<Input>
	take(n: number): QuerySource<Input>
	distinct(): QuerySource<Input>
	join<Inner, Key, Result>(
		inner: QuerySource<Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, inner: Inner | null) => Result,
		mode?: JoinKind
	): QuerySource<Result>
	groupBy<Key extends LxValue, Result>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result,
		comparer?: (a: Key, b: Key) => boolean
	): QuerySource<Result>
	aggregateBy<Key, Acc>(
		keySelector: (item: Input) => Key,
		seed: Acc,
		func: (acc: Acc, item: Input) => Acc,
		comparer?: (a: Key, b: Key) => boolean
	): QuerySource<{ key: Key; value: Acc }>
	defaultIfEmpty(dft?: Input): QuerySource<Input>
	order(): QuerySource<Input>
	orderDescending(): QuerySource<Input>
	countBy<Key>(keySelector: (item: Input) => Key): QuerySource<{ key: Key; count: number }>
	toDictionary<Key, Element = Input>(
		keySelector: (item: Input) => Key,
		elementSelector?: (item: Input) => Element
	): Promise<Map<Key, Element>>
	toLookup<Key, Element = Input>(
		keySelector: (item: Input) => Key,
		elementSelector?: (item: Input) => Element
	): Promise<Map<Key, Element[]>>
	toHashSet(): Promise<Set<Input>>
	toList(): Promise<Input[]>
	cast<Output>(fn: (item: Input) => Output): QuerySource<Output>
	ofType<Output extends Input>(guard: (item: Input) => item is Output): QuerySource<Output>
	count(predicate?: (item: Input) => boolean): Promise<number>
	longCount(predicate?: (item: Input) => boolean): Promise<number>
	sum(selector?: (item: Input) => number): Promise<number>
	avg(selector?: (item: Input) => number): Promise<number>
	average(selector?: (item: Input) => number): Promise<number>
	min(selector?: (item: Input) => number): Promise<number>
	max(selector?: (item: Input) => number): Promise<number>
	minBy<Key>(keySelector: (item: Input) => Key): Promise<Input | null>
	maxBy<Key>(keySelector: (item: Input) => Key): Promise<Input | null>
	aggregate<Acc>(
		seed: Acc,
		func: (acc: Acc, item: Input) => Acc,
		resultSelector?: (acc: Acc) => any
	): Promise<any>
}
export interface SubQuerySource<Input> {
	where(predicate: (item: Input) => boolean): SubQuerySource<Input>
	whereIndexed(predicate: (item: Input, index: number) => boolean): SubQuerySource<Input>
	select<Output>(selector: (item: Input) => Output): SubQuerySource<Output>
	selectIndexed<Output>(selector: (item: Input, index: number) => Output): SubQuerySource<Output>
	toArray(): Input[]
	first(predicate?: (item: Input) => boolean): Input
	firstOrDefault(predicate?: ((item: Input) => boolean) | null, dft?: Input | null): Input | null
	single(predicate?: (item: Input) => boolean): Input
	singleOrDefault(predicate?: ((item: Input) => boolean) | null, dft?: Input | null): Input | null
	last(predicate?: (item: Input) => boolean): Input
	lastOrDefault(predicate?: ((item: Input) => boolean) | null, dft?: Input | null): Input | null
	elementAt(index: number): Input
	elementAtOrDefault(index: number, dft?: Input | null): Input | null
	any(predicate?: (item: Input) => boolean): boolean
	all(predicate: (item: Input) => boolean): boolean
	contains(value: Input): boolean
	sequenceEqual(other: SubQuerySource<Input> | Input[]): boolean
	concat(other: SubQuerySource<Input> | Input[]): SubQuerySource<Input>
	union(other: SubQuerySource<Input> | Input[]): SubQuerySource<Input>
	unionBy<Key>(
		other: SubQuerySource<Input> | Input[],
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SubQuerySource<Input>
	intersect(other: SubQuerySource<Input> | Input[]): SubQuerySource<Input>
	intersectBy<Key>(
		other: SubQuerySource<Input> | Input[],
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SubQuerySource<Input>
	except(other: SubQuerySource<Input> | Input[]): SubQuerySource<Input>
	exceptBy<Key>(
		other: SubQuerySource<Input> | Input[],
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SubQuerySource<Input>
	distinctBy<Key>(
		keySelector: (item: Input) => Key,
		comparer?: (a: Key, b: Key) => boolean
	): SubQuerySource<Input>
	reverse(): SubQuerySource<Input>
	append(item: Input): SubQuerySource<Input>
	prepend(item: Input): SubQuerySource<Input>
	skipWhile(predicate: (item: Input) => boolean): SubQuerySource<Input>
	takeWhile(predicate: (item: Input) => boolean): SubQuerySource<Input>
	skipLast(n: number): SubQuerySource<Input>
	takeLast(n: number): SubQuerySource<Input>
	chunk(size: number): SubQuerySource<Input[]>
	zip<Other, Result>(
		other: SubQuerySource<Other> | Other[],
		selector: (a: Input, b: Other) => Result
	): SubQuerySource<Result>
	selectMany<Output>(
		selector: (item: Input) => SubQuerySource<Output> | Output[] | Iterable<Output>
	): SubQuerySource<Output>
	groupJoin<Inner, Key, Result>(
		inner: SubQuerySource<Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, group: SubQuerySource<Inner>) => Result
	): SubQuerySource<Result>
	orderBy(selector: (item: Input) => any): SubQuerySource<Input>
	orderByDescending(selector: (item: Input) => any): SubQuerySource<Input>
	thenBy(selector: (item: Input) => any): SubQuerySource<Input>
	thenByDescending(selector: (item: Input) => any): SubQuerySource<Input>
	skip(n: number): SubQuerySource<Input>
	take(n: number): SubQuerySource<Input>
	distinct(): SubQuerySource<Input>
	join<Inner, Key, Result>(
		inner: SubQuerySource<Inner> | Inner[],
		outerKey: (item: Input) => Key,
		innerKey: (item: Inner) => Key,
		result: (outer: Input, inner: Inner | null) => Result,
		mode?: JoinKind
	): SubQuerySource<Result>
	groupBy<Key extends LxValue, Result>(
		keySelector: (item: Input) => Key,
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result,
		comparer?: (a: Key, b: Key) => boolean
	): SubQuerySource<Result>
	aggregateBy<Key, Acc>(
		keySelector: (item: Input) => Key,
		seed: Acc,
		func: (acc: Acc, item: Input) => Acc,
		comparer?: (a: Key, b: Key) => boolean
	): SubQuerySource<{ key: Key; value: Acc }>
	defaultIfEmpty(dft?: Input): SubQuerySource<Input>
	order(): SubQuerySource<Input>
	orderDescending(): SubQuerySource<Input>
	countBy<Key>(keySelector: (item: Input) => Key): SubQuerySource<{ key: Key; count: number }>
	toDictionary<Key, Element = Input>(
		keySelector: (item: Input) => Key,
		elementSelector?: (item: Input) => Element
	): Map<Key, Element>
	toLookup<Key, Element = Input>(
		keySelector: (item: Input) => Key,
		elementSelector?: (item: Input) => Element
	): Map<Key, Element[]>
	toHashSet(): Set<Input>
	toList(): Input[]
	cast<Output>(fn: (item: Input) => Output): SubQuerySource<Output>
	ofType<Output extends Input>(guard: (item: Input) => item is Output): SubQuerySource<Output>
	count(predicate?: (item: Input) => boolean): number
	longCount(predicate?: (item: Input) => boolean): number
	sum(selector?: (item: Input) => number): number
	avg(selector?: (item: Input) => number): number
	average(selector?: (item: Input) => number): number
	min(selector?: (item: Input) => number): number
	max(selector?: (item: Input) => number): number
	minBy<Key>(keySelector: (item: Input) => Key): Input | null
	maxBy<Key>(keySelector: (item: Input) => Key): Input | null
	aggregate<Acc>(
		seed: Acc,
		func: (acc: Acc, item: Input) => Acc,
		resultSelector?: (acc: Acc) => any
	): any
}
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
		_d: (outer: Input, group: SubQuerySource<Inner>) => Result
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
		resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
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
