export function mapObject<T, R>(
	obj: Record<PropertyKey, T>,
	mapper: (value: T, key: PropertyKey) => R
): Record<PropertyKey, R> {
	return Object.fromEntries(Object.entries(obj).map(([key, value]) => [key, mapper(value, key)]))
}
