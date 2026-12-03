# @linq.ts/knex

A Knex.js query provider for `@linq.ts/core` that translates LINQ-style queries to SQL using Knex query builder.

## Overview

The `@linq.ts/knex` package provides a database query provider that integrates with Knex.js, allowing you to write LINQ-style queries that are translated to SQL and executed against your database.

## Installation

```bash
pnpm add @linq.ts/knex knex
```

**Note**: This package is currently marked as `private` and is part of the workspace. You'll also need to install the appropriate database driver (e.g., `sqlite3`, `pg`, `mysql2`).

## Features

- Translate LINQ-style queries to SQL via Knex
- Support for filtering, projection, ordering, and grouping
- String operations (startsWith, endsWith, contains, toUpperCase, toLowerCase)
- Arithmetic operations
- Aggregation functions (count, sum, avg, min, max)
- Type-safe query building

## Usage

### Setup

```typescript
import knex, { type Knex } from 'knex'
import { KnexQueryProvider } from '@linq.ts/knex'

// Create a Knex instance
const db = knex({
  client: 'sqlite3',
  connection: {
    filename: ':memory:',
  },
  useNullAsDefault: true,
})

// Create the query provider
const provider = new KnexQueryProvider(db)

// Create your table schema
await db.schema.createTable('users', (table) => {
  table.increments('id')
  table.string('name')
  table.integer('age')
  table.string('department')
})
```

### Basic Queries

```typescript
interface User {
  id: number
  name: string
  age: number
  department: string
}

// Filter users
const adults = await provider
  .from<User>('users')
  .where((user) => user.age >= 18)
  .toArray()

// Project specific fields
const names = await provider
  .from<User>('users')
  .select((user) => ({ name: user.name, age: user.age }))
  .toArray()

// Combine filtering and projection
const hrUsers = await provider
  .from<User>('users')
  .where((user) => user.department === 'HR')
  .select((user) => ({ name: user.name, age: user.age }))
  .toArray()
```

### Ordering

```typescript
// Order by age ascending
const sorted = await provider
  .from<User>('users')
  .orderBy((user) => user.age)
  .toArray()

// Order by age descending
const reverseSorted = await provider
  .from<User>('users')
  .orderByDescending((user) => user.age)
  .toArray()
```

### String Operations

```typescript
// Filter by string prefix
const aNames = await provider
  .from<User>('users')
  .where((user) => user.name.startsWith('A'))
  .toArray()

// Transform strings in projection
const upperNames = await provider
  .from<User>('users')
  .select((user) => ({
    name: user.name.toUpperCase(),
  }))
  .toArray()

// String concatenation
const greetings = await provider
  .from<User>('users')
  .select((user) => ({
    greeting: `${user.name}!`,
  }))
  .toArray()

// Using concat method
const concatNames = await provider
  .from<User>('users')
  .select((user) => ({
    name: user.name.concat('!'),
  }))
  .toArray()
```

### Grouping

```typescript
// Group by department with aggregations
const departmentStats = await provider
  .from<User>('users')
  .groupBy(
    (user) => user.department,
    (key, items) => ({
      department: key,
      count: items.count(),
      averageAge: items.avg((user) => user.age),
    })
  )
  .toArray()
```

### Aggregations

```typescript
// Count all users
const count = await provider.from<User>('users').count()

// Sum of ages
const totalAge = await provider
  .from<User>('users')
  .sum((user) => user.age)

// Average age
const avgAge = await provider
  .from<User>('users')
  .avg((user) => user.age)

// Minimum age
const minAge = await provider
  .from<User>('users')
  .min((user) => user.age)

// Maximum age
const maxAge = await provider
  .from<User>('users')
  .max((user) => user.age)
```

### First and Default Values

```typescript
// Get first user
const first = await provider.from<User>('users').first()

// Get first with condition
const firstAdult = await provider
  .from<User>('users')
  .where((user) => user.age >= 18)
  .first()

// Default if empty
const result = await provider
  .from<User>('users')
  .where((user) => user.age > 100)
  .defaultIfEmpty({ id: 0, name: 'Default', age: 0, department: 'None' })
```

## Architecture

### Components

- **`KnexQueryProvider`**: Main provider class that creates query sources from table names
- **`KnexQuerySource`**: Query source implementation that builds Knex queries
- **`engine.ts`**: Translation functions that convert `DbValue` trees to Knex query builder calls

### Query Translation

The package uses the expression parsing from `@linq.ts/core/provide` to:

1. Parse JavaScript predicate/selector functions into `DbValue` AST trees
2. Convert `DbValue` trees to Knex query builder calls via functions in `engine.ts`:
   - `toKnexWhere()`: Converts predicates to WHERE clauses
   - `toKnexSelect()`: Converts selectors to SELECT clauses
   - `toKnexOrderBy()`: Converts order selectors to ORDER BY clauses
   - `toKnexGroupBy()`: Converts groupBy operations to GROUP BY clauses
   - `postProcessKnexQuery()`: Post-processes query results (handles boolean markers, grouped values)

### Supported Operations

#### Comparison Operators
- `=`, `!=`, `<`, `>`, `<=`, `>=`
- Translated to SQL comparison operators

#### Arithmetic Operators
- `+`, `-`, `*`, `/`, `%`
- Translated to SQL arithmetic expressions using `whereRaw()` or `selectRaw()`

#### String Operations
- `startsWith()`, `endsWith()`, `contains()`: Translated to SQL `LIKE` patterns
- `toUpperCase()`, `toLowerCase()`: Translated to SQL `UPPER()` and `LOWER()` functions
- String concatenation: Supported via template literals and `+` operator

#### Boolean Operations
- `&&`: Translated to SQL `AND` conditions
- `||`: Translated to SQL `OR` conditions

### Boolean Value Handling

The package uses Private Use Area Unicode characters as markers for boolean values in SQL (since SQL doesn't have native boolean types in all databases):
- `\uEE10` represents `false`
- `\uEE11` represents `true`

These are converted back to actual boolean values in `postProcessKnexQuery()`.

### Limitations

1. **Group By**: Currently supports grouping by single column names only. Complex key selectors are not yet fully supported.

2. **String Operations**: Some string operations may not be supported in WHERE clauses if they don't return boolean values.

3. **Database Compatibility**: The package is tested with SQLite, but should work with other databases supported by Knex. Some features may require database-specific SQL functions.

4. **Complex Expressions**: Very complex nested expressions may not be fully supported yet.

## Examples

See the test files for comprehensive examples:
- `tests/basics.test.ts`: Basic query operations
- `tests/group.test.ts`: Grouping and aggregation examples

## Type Safety

The package maintains full type safety:
- Table names are type-checked through the `from<T>()` method
- Selector functions are type-checked
- Query results maintain the correct types
- TypeScript will catch type mismatches at compile time

## Database Support

The package works with any database supported by Knex.js:
- SQLite
- PostgreSQL
- MySQL
- MariaDB
- SQL Server
- Oracle

Note that some operations may require database-specific SQL functions, and boolean handling may vary between databases.

## Future Improvements

Based on the code comments, future enhancements may include:
- Better support for complex GROUP BY operations
- Support for more string operations
- Enhanced database-specific optimizations
- Support for JSON aggregation functions (json_agg, JSON_ARRAYAGG, etc.) where available

