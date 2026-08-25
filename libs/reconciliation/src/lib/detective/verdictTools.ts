import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import * as z from 'zod/v4';
import { EvidenceBundle, Verdict } from '../types';

/**
 * zod is imported from the `zod/v4` subpath, not the package root.
 *
 * The Agent SDK's types are built against zod v4 and it declares `zod@^4` as a peer, which pnpm
 * reports as unmet against this project's `3.25.76`. The warning is cosmetic: 3.25 is the bridge
 * release that ships v4 under this subpath, so the schemas below are the v4 types the SDK expects.
 */
const dataFixSchema = z.object({
  action: z.enum(['insert_missing_tx', 'delete_duplicate', 'correct_value']),
  hash: z.string(),
  field: z.string().optional(),
  reason: z.string(),
});

const codeFixSchema = z.object({
  file: z.string(),
  rootCause: z.string(),
  suggestedFix: z.string(),
});

export type VerdictCapture = { current: Verdict | null };

/**
 * Builds the Detective's tool surface.
 *
 * `submit_verdict` is how structure is enforced. The Agent SDK has no `output_config`, so the tool
 * schema is the contract — a verdict that does not match it is never produced, rather than being
 * produced as prose and failing to parse.
 */
export const buildVerdictServer = (
  evidence: EvidenceBundle,
  capture: VerdictCapture,
) =>
  createSdkMcpServer({
    name: 'reconcile',
    version: '1.0.0',
    tools: [
      tool(
        'get_evidence',
        'Returns the deterministic reconciliation evidence bundle for the sync under ' +
          'investigation. The arithmetic in it is already exact.',
        {},
        async () => ({
          content: [
            { type: 'text' as const, text: JSON.stringify(evidence, null, 2) },
          ],
        }),
      ),
      tool(
        'submit_verdict',
        'Submit the final root-cause verdict. Call exactly once, as the last thing you do.',
        {
          status: z.enum([
            'consistent',
            'data_discrepancy',
            'code_bug',
            'expected_divergence',
          ]),
          explanation: z.string(),
          evidence: z.array(z.string()),
          dataFixes: z.array(dataFixSchema),
          codeFix: codeFixSchema.nullable(),
        },
        async (args) => {
          capture.current = {
            syncId: evidence.sync.id,
            address: evidence.sync.address,
            status: args.status,
            explanation: args.explanation,
            evidence: args.evidence,
            dataFixes: args.dataFixes,
            codeFix: args.codeFix,
          };

          return {
            content: [{ type: 'text' as const, text: 'Verdict recorded.' }],
          };
        },
      ),
    ],
  });
