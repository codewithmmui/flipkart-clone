module.exports = {
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/src'],
  transform: { '^.+\\.(t|j)sx?$': ['ts-jest', { tsconfig: { jsx: 'react-jsx', esModuleInterop: true } }] },
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1', '\\.(css)$': '<rootDir>/src/test/style-mock.js', '^next/image$': '<rootDir>/src/test/next-image-mock.tsx', '^next/link$': '<rootDir>/src/test/next-link-mock.tsx' },
  setupFilesAfterEnv: ['<rootDir>/src/test/setup.ts'],
};
