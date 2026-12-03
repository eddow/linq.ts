import type { Department, SalaryUser, User } from './provider'

// Mirrors of the sqlite fixture rows (insertion order), used as the
// in-memory oracle for every parity case.
export const arrayUsers: User[] = [
	{ id: 1, name: 'Alice', age: 25, department: 'HR' },
	{ id: 2, name: 'Bob', age: 30, department: 'IT' },
	{ id: 3, name: 'Charlie', age: 35, department: 'HR' },
	{ id: 4, name: 'David', age: 28, department: 'IT' },
]

export const arrayDepartments: Department[] = [
	{ id: 1, name: 'HR' },
	{ id: 2, name: 'IT' },
	{ id: 3, name: 'Finance' },
]

export const arrayStaff: SalaryUser[] = [
	{ id: 1, name: 'Alice', age: 25, department: 'HR', salary: 50000, managerId: null },
	{ id: 2, name: 'Bob', age: 30, department: 'IT', salary: 60000, managerId: 1 },
	{ id: 3, name: 'Charlie', age: 35, department: 'HR', salary: 55000, managerId: 1 },
	{ id: 4, name: 'David', age: 28, department: 'IT', salary: 65000, managerId: 2 },
]

/** Order-insensitive row comparison for parity assertions. */
export function sortRows<T>(rows: T[]): T[] {
	return [...rows].sort((a, b) =>
		JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0
	)
}
