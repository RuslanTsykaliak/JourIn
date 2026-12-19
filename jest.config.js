// jest.config.js
const nextJest = require('next/jest');

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: './',
});

// Add any custom config to be passed to Jest
const customJestConfig = {
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testEnvironment: 'jest-environment-jsdom',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    // jsdom picks the package's ESM "browser" build, which Jest can't run; use its CommonJS build.
    '^@vercel/analytics/next$': '<rootDir>/node_modules/@vercel/analytics/dist/next/index.js',
  },
  // US053: each worker's heap grew from ~60 MB to ~460 MB over a full run, and a worker once
  // crashed (SIGSEGV) on a busy Mac. Restart a worker between test files once it passes 512 MB.
  workerIdleMemoryLimit: '512MB',
  testPathIgnorePatterns: [
    '<rootDir>/__tests__/test-utils.tsx'
  ],
  // Add more setup options before each test is run
  // setupFiles: ['<rootDir>/jest.setup.js'],
};

// createJestConfig is exported in this way to ensure that next/jest can load the Next.js configuration, which is async
module.exports = createJestConfig(customJestConfig);