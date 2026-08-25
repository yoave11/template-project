const { pathsToModuleNameMapper } = require('ts-jest');
const { compilerOptions } = require('../../tsconfig.base.json');

export default {
  displayName: 'server',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  setupFiles: ['../../jest.setup.ts'],
  coverageDirectory: '../../coverage/apps/server',
  moduleNameMapper: {
    // The agent SDK is ESM only, and Jest does not transform node_modules. createApp mounts the
    // reconciliation routes, so every server suite imports it transitively and fails to parse
    // without this. See the stub for details.
    '^@anthropic-ai/claude-agent-sdk$': '<rootDir>/src/__mocks__/claudeAgentSdk.ts',
    ...pathsToModuleNameMapper(compilerOptions.paths, { prefix: '<rootDir>/../../' }),
  },
};
