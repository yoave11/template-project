/** Budgets are generous because `POST /reconcile` is synchronous by design. */
const DEFAULT_AGENT_TIMEOUT_MS = '300000';
const DEFAULT_TOTAL_TIMEOUT_MS = '900000';

export type ReconciliationConfig = {
  /**
   * Read so that a missing key fails fast with a useful message rather than surfacing as an
   * opaque 401 from inside an agent run.
   */
  anthropicApiKey: string;
  /**
   * Agent 3 pushes a branch and opens a pull request. Off unless explicitly enabled, so that a
   * stray call cannot spam a repository.
   */
  allowPullRequests: boolean;
  agentTimeoutMs: number;
  totalTimeoutMs: number;
};

export const readReconciliationConfig = (): ReconciliationConfig => {
  const anthropicApiKey = process.env['ANTHROPIC_API_KEY'];

  if (!anthropicApiKey) {
    throw new Error(
      'ANTHROPIC_API_KEY is not set. Add it to .env before calling POST /reconcile.',
    );
  }

  return {
    anthropicApiKey,
    allowPullRequests: process.env['RECONCILE_ALLOW_PR'] === 'true',
    agentTimeoutMs: parseInt(
      process.env['RECONCILE_AGENT_TIMEOUT_MS'] || DEFAULT_AGENT_TIMEOUT_MS,
    ),
    totalTimeoutMs: parseInt(
      process.env['RECONCILE_TOTAL_TIMEOUT_MS'] || DEFAULT_TOTAL_TIMEOUT_MS,
    ),
  };
};
