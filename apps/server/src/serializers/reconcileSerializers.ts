import { ReconciliationResult } from '@bismarck/reconciliation';

/**
 * Responses use snake_case, matching the rest of the API.
 *
 * `pr_url` is null whenever no pull request was opened — because the fault was in data rather
 * than code, or because `RECONCILE_ALLOW_PR` is off.
 */
export const serializeReconciliation = (result: ReconciliationResult) => ({
  reconciliation_id: result.id,
  sync_id: result.syncId,
  address: result.address,
  status: result.status,
  explanation: result.explanation,
  actions: result.actions.map((action) => ({
    sync_id: action.syncId,
    action: action.action,
    details: action.details,
  })),
  pr_url: result.pullRequest?.url ?? null,
  pr_summary: result.pullRequest?.summary ?? null,
});
