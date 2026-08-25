import {
  ReconciliationRepository,
  SyncRepository,
  SyncModel,
} from '@bismarck/database';
import { EtherscanClient, normalizeAddress } from '@bismarck/ethereum';
import { runCodeFixer } from './codeFixer/runCodeFixer';
import { runDataFixer } from './dataFixer/runDataFixer';
import { runDetective } from './detective/runDetective';
import { buildEvidence } from './evidence/buildEvidence';
import {
  AppliedAction,
  PullRequest,
  ReconciliationResult,
  Verdict,
} from './types';

const syncRepository = new SyncRepository();
const reconciliationRepository = new ReconciliationRepository();

/** Raised when the address has never been synced. Translated to 404 by the server. */
export class SyncNotFoundError extends Error {
  constructor(address: string) {
    super(`No sync stored for wallet ${address}. Run POST /start_sync first.`);
    this.name = 'SyncNotFoundError';
  }
}

const applyFixes = (
  client: EtherscanClient,
  sync: SyncModel,
  verdict: Verdict,
): Promise<[AppliedAction[], PullRequest | null]> =>
  Promise.all([
    verdict.dataFixes.length > 0
      ? runDataFixer(client, sync, verdict)
      : Promise.resolve<AppliedAction[]>([]),
    verdict.codeFix
      ? runCodeFixer(verdict)
      : Promise.resolve<PullRequest | null>(null),
  ]);

/**
 * Agent 4 — the Supervisor.
 *
 * Deliberately not a language model. Its logic is a load, a branch, and a join; a model here would
 * buy nondeterminism and latency for no capability. The intelligence belongs in the three agents
 * it calls, and the arithmetic belongs in `buildEvidence` beneath them.
 *
 * Reconciles the most recent sync only. Older syncs are historical records of what was seen at the
 * time, not claims about the present.
 */
export const reconcile = async (
  client: EtherscanClient,
  address: string,
): Promise<ReconciliationResult> => {
  const normalized = normalizeAddress(address);
  const sync = await syncRepository.findLatestBalance(normalized);

  if (!sync) {
    throw new SyncNotFoundError(normalized);
  }

  const evidence = await buildEvidence(client, sync);
  const verdict = await runDetective(evidence);
  const [actions, pullRequest] = await applyFixes(client, sync, verdict);

  const record = await reconciliationRepository.record({
    address: normalized,
    syncId: sync.id,
    status: verdict.status,
    explanation: verdict.explanation,
    actions,
    prUrl: pullRequest?.url ?? null,
  });

  return {
    id: record.id,
    syncId: sync.id,
    address: normalized,
    status: verdict.status,
    explanation: verdict.explanation,
    actions,
    pullRequest,
  };
};
