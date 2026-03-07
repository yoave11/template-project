const path = require('path');
const { pathsToModuleNameMapper } = require('ts-jest');
const { compilerOptions } = require('./tsconfig.base.json');

const workspaceRoot = __dirname;

module.exports = {
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: path.join(workspaceRoot, 'tsconfig.base.json') }],
  },
  moduleNameMapper: pathsToModuleNameMapper(compilerOptions.paths, { prefix: workspaceRoot + '/' }),
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
};
