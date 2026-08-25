import { CanUseTool } from '@anthropic-ai/claude-agent-sdk';

/**
 * The actual allowlist.
 *
 * `allowedTools` does NOT restrict anything — the SDK documents it as "auto-allowed without
 * prompting", and a run configured with `allowedTools: ['Read']` was observed executing `Bash`.
 * Restriction comes from three places: `disallowedTools` (removes a tool from the model's
 * context), `permissionMode: 'dontAsk'` (deny anything not pre-approved), and this handler, which
 * denies by default and records what was attempted.
 */
export const denyUnlessExpected =
  (agent: string, expected: readonly string[]): CanUseTool =>
  async (toolName, input) => {
    if (expected.includes(toolName)) {
      return { behavior: 'allow', updatedInput: input };
    }

    console.warn(`[${agent}] denied tool outside its allowlist: ${toolName}`);

    return {
      behavior: 'deny',
      message: `${toolName} is not available to this agent.`,
    };
  };
