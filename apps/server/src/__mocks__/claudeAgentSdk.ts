/**
 * Stub for `@anthropic-ai/claude-agent-sdk`.
 *
 * The package ships ESM only (`sdk.mjs`), and Jest ignores `node_modules` when transforming, so
 * importing it fails to parse and takes down every suite that reaches `createApp` — the server
 * mounts the reconciliation routes, which pull the SDK in transitively.
 *
 * The server suites exercise `/items` and the Ethereum endpoints and never run an agent, so a
 * stub is enough. Any reconciliation test that actually needs the SDK should mock it explicitly
 * rather than rely on this.
 */
const notStubbed = (name: string) => () => {
  throw new Error(
    `${name} was called through the Jest stub for @anthropic-ai/claude-agent-sdk. ` +
      'Mock it explicitly in the test that needs it.'
  );
};

export const query = notStubbed('query');
export const createSdkMcpServer = notStubbed('createSdkMcpServer');
export const tool = notStubbed('tool');
