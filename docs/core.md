# @linq.ts/core

A TypeScript library providing LINQ-style query capabilities for in-memory collections and a foundation for database query providers.

## Overview

The `@linq.ts/core` package provides a type-safe, LINQ-inspired query API for working with collections in TypeScript. It includes:

- **Query Interface**: A fluent API for filtering, projecting, ordering, and aggregating data
- **Array Provider**: In-memory query execution for JavaScript arrays
- **Expression Parsing**: AST-based parsing of JavaScript expressions for translation to database queries
- **Type System**: Type-safe representation of query operations and database types

## Installation

```bash
pnpm add @linq.ts/core
```

## Core Concepts

### QuerySource Interface

The `QuerySource<Input>` interface provides a fluent API for querying data:

```typescript
interface QuerySource<Input> {
  where(predicate: (item: Input) => boolean): QuerySource<Input>
  select<Output extends LxObject>(selector: (item: Input) => Output): QuerySource<Output>
  toArray(): Promise<Input[]>
  first(): Promise<Input | null>
  orderBy(selector: (item: Input) => any): QuerySource<Input>
  orderByDescending(selector: (item: Input) => any): QuerySource<Input>
  groupBy<Key extends LxValue, Result extends LxObject>(
    keySelector: (item: Input) => Key,
    resultSelector: (key: Key, items: SubQuerySource<Input>) => Result
  ): QuerySource<Result>
  defaultIfEmpty(dft: Input): Promise<Input>
  count(): Promise<number>
  sum(selector: (item: Input) => number): Promise<number>
  avg(selector: (item: Input) => number): Promise<number>
  min(selector: (item: Input) => number): Promise<number>
  max(selector: (item: Input) => number): Promise<number>
}
```

### Type System

The package defines a type system for representing query operations:

- **LxValue**: Base type for all query values (atoms or objects)
- **LxAtom**: Primitive values (number, string, boolean, null)
- **LxObject**: Object types with string keys
- **DbType**: Type representation for database schema
- **DbValue**: Abstract base class for query expression values
- **DbAtom**: Represents literal values
- **DbVariable**: Represents column/variable references
- **DbOperator**: Represents operations (comparison, arithmetic, string operations)
- **DbObject**: Represents object projections

## Usage

### Basic Querying with Arrays

```typescript
import { from } from '@linq.ts/core'

interface User {
  id: number
  name: string
  age: number
  email: string
}

const users: User[] = [
  { id: 1, name: 'Alice', age: 25, email: 'alice@example.com' },
  { id: 2, name: 'Bob', age: 30, email: 'bob@example.com' },
  { id: 3, name: 'Charlie', age: 20, email: 'charlie@example.com' },
]

// Filter users by age
const adults = await from(users)
  .where((u) => u.age >= 18)
  .toArray()

// Project specific fields
const names = await from(users)
  .select((u) => ({ name: u.name, age: u.age }))
  .toArray()

// Order by age
const sorted = await from(users)
  .orderBy((u) => u.age)
  .toArray()

// Get first result
const first = await from(users)
  .where((u) => u.age > 25)
  .first()
```

### Filtering

```typescript
// Single condition
const filtered = await from(users)
  .where((u) => u.age > 25)
  .toArray()

// Multiple conditions (chained)
const multiFiltered = await from(users)
  .where((u) => u.age > 20)
  .where((u) => u.name.startsWith('A'))
  .toArray()
```

### Projection

```typescript
// Select specific fields
const projected = await from(users)
  .select((u) => ({
    id: u.id,
    name: u.name.toUpperCase(),
    isAdult: u.age >= 18,
  }))
  .toArray()

// Transform with string operations
const transformed = await from(users)
  .select((u) => ({
    email: `${u.name} ${u.email}`,
  }))
  .toArray()
```

### Ordering

```typescript
// Ascending order
const ascending = await from(users)
  .orderBy((u) => u.age)
  .toArray()

// Descending order
const descending = await from(users)
  .orderByDescending((u) => u.age)
  .toArray()

// Order by transformed value
const byUpperName = await from(users)
  .orderBy((u) => u.name.toUpperCase())
  .toArray()
```

### Grouping

```typescript
interface User {
  id: number
  name: string
  age: number
  department: string
  salary: number
}

const users: User[] = [
  { id: 1, name: 'Alice', age: 25, department: 'HR', salary: 50000 },
  { id: 2, name: 'Bob', age: 30, department: 'IT', salary: 60000 },
  { id: 3, name: 'Charlie', age: 35, department: 'HR', salary: 55000 },
]

// Group by department with aggregations
const grouped = await from(users)
  .groupBy(
    (u) => u.department,
    (key, items) => ({
      department: key,
      count: items.count(),
      averageAge: items.avg((item) => item.age),
      totalSalary: items.sum((item) => item.salary),
    })
  )
  .toArray()

// Group by computed key
const ageGroups = await from(users)
  .groupBy(
    (u) => Math.floor(u.age / 10) * 10,
    (key, items) => ({
      ageRange: `${key}-${key + 9}`,
      count: items.count(),
    })
  )
  .toArray()
```

### Aggregations

```typescript
// Count
const count = await from(users).count()

// Sum
const totalAge = await from(users).sum((u) => u.age)

// Average
const avgAge = await from(users).avg((u) => u.age)

// Min
const minAge = await from(users).min((u) => u.age)

// Max
const maxAge = await from(users).max((u) => u.age)
```

### First and Default Values

```typescript
// Get first result
const first = await from(users)
  .where((u) => u.age > 30)
  .first()

// Default if empty
const result = await from(users)
  .where((u) => u.age > 100)
  .defaultIfEmpty({ id: 0, name: 'Default', age: 0, email: 'default@example.com' })
```

## Expression Parsing

The package includes AST-based expression parsing for translating JavaScript expressions to database queries. This is used by database providers to convert LINQ-style queries to SQL.

### Parse Functions

- **`parsePredicate(predicate)`**: Parses a boolean predicate function
- **`parseObject(selector)`**: Parses an object projection selector
- **`parseValue(selector)`**: Parses a value selector
- **`parseGroupResult(resultSelector)`**: Parses a groupBy result selector

These functions use Acorn to parse JavaScript function source code and convert it to a `DbValue` tree that can be translated to SQL or other query languages.

## Supported Operations

### Comparison Operators
- `=`, `!=`, `<`, `>`, `<=`, `>=`

### Arithmetic Operators
- `+`, `-`, `*`, `/`, `%`

### String Operations
- `toUpperCase()`, `toLowerCase()`
- `startsWith()`, `endsWith()`, `contains()`
- `concat()`, `replace()`, `substring()`
- `indexOf()`, `length()`, `trim()`

### Boolean Operations
- `&&`, `||`, `!`
- `isEmpty()`, `isNullOrEmpty()`, `isNotNull()`

### Null Coalescing
- `??` (nullish coalescing)
- `?:` (ternary operator)

## Architecture

### Module Structure

- **`query.ts`**: Defines the `QuerySource` and `QueryProvider` interfaces
- **`array.ts`**: Implements in-memory array query provider
- **`lx-types.ts`**: Type system definitions
- **`nodes.ts`**: AST node parsing and conversion
- **`parse.ts`**: High-level parsing functions for predicates, selectors, etc.
- **`provide.ts`**: Re-exports parsing and type utilities for provider implementations
- **`utils.ts`**: Utility functions

### Exports

The package exports two main entry points:

1. **Main export** (`@linq.ts/core`): Query interfaces and array provider
2. **Provider export** (`@linq.ts/core/provide`): Parsing utilities and type system for building custom providers

## Type Safety

The package leverages TypeScript's type system to ensure:

- Type-safe query operations
- Compile-time checking of selector functions
- Type inference for query results
- Type-safe aggregations

## Examples

See the test files for comprehensive examples:
- `tests/array.test.ts`: Array query examples
- `tests/query.test.ts`: General query examples
- `tests/groupBy.test.ts`: Grouping examples

## Building Custom Providers

To build a custom query provider (e.g., for a different database), extend `BaseQuerySource` and implement the required methods. Use the parsing utilities from `@linq.ts/core/provide` to convert JavaScript expressions to `DbValue` trees that can be translated to your query language.

See `@linq.ts/knex` for an example implementation.

