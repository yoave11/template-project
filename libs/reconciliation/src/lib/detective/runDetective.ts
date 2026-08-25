import { query } from '@anthropic-ai/claude-agent-sdk';
import { readReconciliationConfig } from '../config';
import { ReconciliationError, ReconciliationTimeoutError } from '../errors';
import { denyUnlessExpected } from '../toolGuard';
import { EvidenceBundle, Verdict } from '../types';
import { buildDetectivePrompt } from './prompt';
import { buildVerdictServer, VerdictCapture } from './verdictTools';

/**
 * Everything the Detective may reach.
 *
 * Read-only source access plus its own two tools. No shell, no writes, no network — it reads
 * attacker-influenced chain data, so the smallest useful surface is the right one.
 */
const DETECTIVE_TOOLS = [
  'mcp__reconcile__get_evidence',
  'mcp__reconcile__submit_verdict',
  'Read',
  'Grep',
  'Glob',
] as const;

const DENIED_TOOLS = [
  'Bash',
  'Write',
  'Edit',
  'NotebookEdit',
  'WebFetch',
  'WebSearch',
  'Task',
];

const MAX_TURNS = 25;

/**
 * Agent 1 — diagnoses why stored data and the chain disagree.
 *
 * Receives the deterministic diff rather than computing it, and returns a schema-enforced verdict
 * rather than prose. Its restriction comes from `disallowedTools`, `permissionMode: 'dontAsk'`,
 * and `canUseTool`; `allowedTools` is passed only to suppress prompts for the tools it should be
 * using, because it does not restrict anything on its own.
 */
export const runDetective = async (
  evidence: EvidenceBundle,
): Promise<Verdict> => {
  const config = readReconciliationConfig();
  const capture: VerdictCapture = { current: null };
  const abortController = new AbortController();

  const timeout = setTimeout(
    () => abortController.abort(),
    config.agentTimeoutMs,
  );

  try {
    for await (const message of query({
      prompt: buildDetectivePrompt(evidence.sync.id, evidence.sync.address),
      options: {
        model: 'claude-opus-5',
        mcpServers: { reconcile: buildVerdictServer(evidence, capture) },
        // Three layers, in the order they take effect.
        //
        // `allowedTools` pre-approves this agent's own tools. The SDK warns that doing so
        // shadows `canUseTool` for those names — that is intended here, since these are exactly
        // the tools the agent is meant to use. Removing them is not an option: with
        // `permissionMode: 'dontAsk'` and nothing pre-approved, every call is denied before the
        // callback runs and the agent finishes without a verdict.
        //
        // `disallowedTools` is the control that actually holds. It strips these from the model's
        // context; a prompt explicitly demanding shell access and file writes was verified to be
        // refused with them set.
        //
        // `canUseTool` catches everything in neither list — deny by default, and log the attempt.
        allowedTools: [...DETECTIVE_TOOLS],
        disallowedTools: DENIED_TOOLS,
        canUseTool: denyUnlessExpected('detective', DETECTIVE_TOOLS),
        permissionMode: 'dontAsk',
        maxTurns: MAX_TURNS,
        cwd: process.cwd(),
        settingSources: [],
        abortController,
      },
    })) {
      if (message.type === 'result' && message.subtype !== 'success') {
        throw new ReconciliationError(
          `Detective run ended as ${message.subtype}`,
          message.subtype,
        );
      }
    }
  } catch (error) {
    if (abortController.signal.aborted) {
      throw new ReconciliationTimeoutError('Detective', config.agentTimeoutMs);
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }

  if (!capture.current) {
    throw new ReconciliationError(
      'Detective finished without submitting a verdict',
      'missing_verdict',
    );
  }

  return capture.current;
};
