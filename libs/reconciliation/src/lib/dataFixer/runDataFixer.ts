import Anthropic from '@anthropic-ai/sdk';
import { sequelize, SyncModel } from '@bismarck/database';
import { EtherscanClient } from '@bismarck/ethereum';
import { readReconciliationConfig } from '../config';
import { ReconciliationError } from '../errors';
import { AppliedAction, Verdict } from '../types';
import { buildDataFixerPrompt } from './prompt';
import { buildDataFixerTools, FixerContext } from './tools';

const MAX_TOKENS = 16000;

/**
 * Agent 2 — applies the row repairs Agent 1 proposed.
 *
 * Runs on the raw SDK rather than the Agent SDK because its entire tool surface should be three
 * typed functions. It writes to a financial table; giving it a shell would be the wrong shape of
 * capability, and the Agent SDK's value is precisely the shell and filesystem it brings.
 *
 * Everything happens inside one database transaction, so a failure part-way through the work list
 * leaves nothing half-applied.
 */
export const runDataFixer = async (
  client: EtherscanClient,
  sync: SyncModel,
  verdict: Verdict,
): Promise<AppliedAction[]> => {
  if (verdict.dataFixes.length === 0) {
    return [];
  }

  const config = readReconciliationConfig();
  const anthropic = new Anthropic({ apiKey: config.anthropicApiKey });

  return sequelize.transaction(async (dbTransaction) => {
    const context: FixerContext = { client, sync, dbTransaction, applied: [] };

    const runner = anthropic.beta.messages.toolRunner({
      model: 'claude-opus-5',
      max_tokens: MAX_TOKENS,
      tools: buildDataFixerTools(context),
      messages: [
        {
          role: 'user',
          content: buildDataFixerPrompt(
            sync.id,
            sync.address,
            verdict.dataFixes,
          ),
        },
      ],
    });

    // `runUntilDone`, not `done`. `done()` waits for the iterator to finish but never starts it,
    // so nothing drives the tool loop and the call hangs until the process is killed.
    const final = await runner.runUntilDone();

    if (final.stop_reason === 'refusal') {
      throw new ReconciliationError(
        'Data fixer refused to apply the repairs',
        final.stop_details?.category ?? 'refusal',
      );
    }

    return context.applied;
  });
};
