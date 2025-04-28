/** @type {import('ts-jest').JestConfigWithTsJest} */
export default {
  preset: 'ts-jest',
  testEnvironment: 'node',
  transform: {
    '^.+\\.tsx?$': 'ts-jest',
  },
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
    '^@linq.ts/core$': '<rootDir>/node_modules/@linq.ts/core/src/index.ts',
    '^@linq.ts/core/provide$': '<rootDir>/node_modules/@linq.ts/core/src/provide.ts'
  },
  extensionsToTreatAsEsm: ['.ts'],
}; 