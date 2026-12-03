export function mapObject<K extends PropertyKey, T, R>(
	obj: Record<K, T>,
	mapper: (value: T, key: K) => R
): Record<K, R> {
	return Object.fromEntries(
		(Object.entries(obj) as [K, T][]).map(([key, value]) => [key, mapper(value, key)])
	) as Record<K, R>
}
