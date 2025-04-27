export default {
	preset: 'ts-jest',
	testEnvironment: 'node',
	extensionsToTreatAsEsm: ['.ts'],
	moduleDirectories: ['node_modules', '<rootDir>/packages'],
	moduleNameMapper: {
		'^(\\.{1,2}/.*)\\.js$': '$1',
		'^@linq.ts/core$': '<rootDir>/packages/core/src',
	},
	
	transform: {
		'^.+\\.tsx?$': [
			'ts-jest',
			{
				useESM: true,
				tsconfig: {
					moduleResolution: 'node16',
					target: 'ES2022',
					module: 'Node16',
					esModuleInterop: true,
					strict: true,
					skipLibCheck: true,
					forceConsistentCasingInFileNames: true,
				},
			},
		],
	},
	testMatch: ['**/__tests__/**/*.ts', '**/?(*.)+(spec|test).ts'],
	moduleFileExtensions: ['ts', 'js', 'json', 'node'],
}
