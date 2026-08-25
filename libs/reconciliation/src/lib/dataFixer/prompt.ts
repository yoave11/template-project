import { DataFix } from '../types';

const describeFix = (fix: DataFix): string =>
  `- ${fix.action} ${fix.hash}${fix.field ? ` (field: ${fix.field})` : ''}\n  reason: ${fix.reason}`;

/**
 * Agent 2's instructions — short by design.
 *
 * The safety of this agent lives in its tools, which re-derive every value from Etherscan, not in
 * its prompt. The prompt only has to convey the work list and the fact that a refusal is a signal
 * to stop rather than to retry.
 */
export const buildDataFixerPrompt = (
  syncId: number,
  address: string,
  fixes: DataFix[],
): string =>
  `
Apply the following repairs to sync ${syncId} of wallet ${address}. They were produced by a
diagnostic pass over a deterministic diff against the chain.

${fixes.map(describeFix).join('\n')}

Call one tool per repair. The tools re-fetch from Etherscan and will refuse a repair the chain
does not support — if one refuses, do not retry it or work around it. Move on, and mention the
refusal in your final message.

When every repair has been attempted, reply with a one-line summary. Do not call any tool twice.
`.trim();
