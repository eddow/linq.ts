/**
 * Map each property of an object through `mapper`, preserving keys.
 *
 * @param obj - source record
 * @param mapper - per-entry transform `(value, key) => result`
 * @returns new record with the same keys and mapped values
 * @example
 * ```ts
 * mapObject({ a: 1 }, (v) => v * 2) // { a: 2 }
 * ```
 */
export function mapObject<K extends PropertyKey, T, R>(
	obj: Record<K, T>,
	mapper: (value: T, key: K) => R
): Record<K, R> {
	return Object.fromEntries(
		(Object.entries(obj) as [K, T][]).map(([key, value]) => [key, mapper(value, key)])
	) as Record<K, R>
}

/**
 * Memoize a single-argument object function by identity (`WeakMap`).
 * Used for per-executor prototype objects so `directCrud` returns a stable
 * view and `===` keeps working across calls.
 */
export function cached1<Arg extends object, Rv>(fn: (arg: Arg) => Rv) {
	const cache = new WeakMap<Arg, Rv>()
	return (arg: Arg) => {
		if (!cache.has(arg)) cache.set(arg, fn(arg))
		return cache.get(arg)!
	}
}

const getProtoHandler = cached1(
	(proto: object): ProxyHandler<object> => ({
		get(source, key, receiver) {
			if (Object.hasOwn(proto, key)) {
				const value = Reflect.get(proto, key)
				return typeof value === 'function'
					? (...args: unknown[]) => value.apply(source, args)
					: value
			}
			return Reflect.get(source, key, receiver)
		},
		has(source, key) {
			return Object.hasOwn(proto, key) || Reflect.has(source, key)
		},
	})
)

/**
 * View `obj` through `proto` without copying: own properties win, missing
 * keys fall back to `proto`, and `proto` functions run with `this === obj`
 * so destructured methods stay bound to their executor. `has` (`in`)
 * reports both sides so feature probes (`'update' in root`) see the mixin.
 */
export function overProto<A extends object, B extends object>(obj: A, proto: B): A & B {
	return new Proxy(obj, getProtoHandler(proto)) as A & B
}
