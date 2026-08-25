import { CodeFix, Verdict } from '../types';

/**
 * Agent 3's instructions.
 *
 * Deliberately narrow. The diagnosis has already happened; re-opening it here produces scope
 * creep, and this agent is the one with write access.
 */
export const buildCodeFixerPrompt = (
  verdict: Verdict,
  codeFix: CodeFix,
): string =>
  `
A reconciliation run against wallet ${verdict.address} traced a data discrepancy to a defect in
this repository.

File: ${codeFix.file}

Root cause:
${codeFix.rootCause}

Suggested fix:
${codeFix.suggestedFix}

Supporting evidence from the diagnosis:
${verdict.evidence.map((line) => `- ${line}`).join('\n')}

Make the smallest change that addresses the root cause. Read the file first and confirm the
defect is really there — the diagnosis came from a different agent working from a data diff, and
it may be wrong about the code. If you cannot find the defect described, change nothing and say
so; that is a useful outcome, not a failure.

Do not refactor surrounding code, rename anything, add abstractions, or fix unrelated problems
you notice along the way. Match the file's existing style: arrow functions, named exports at the
point of definition, explicit return types on exported functions.

If the fix changes observable behaviour, say so plainly in your final message so it can go in the
pull request description.

Do not run git commands and do not commit. The harness handles branching, testing, and the pull
request.
`.trim();
