import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { readReconciliationConfig } from '../config';
import { ReconciliationError, ReconciliationTimeoutError } from '../errors';
import { denyUnlessExpected } from '../toolGuard';
import { PullRequest, Verdict } from '../types';
import { buildCodeFixerPrompt } from './prompt';

const run = promisify(execFile);

/** Read, edit, and search. `Bash` is granted because the agent needs to inspect, but see below. */
const CODE_FIXER_TOOLS = ['Read', 'Edit', 'Grep', 'Glob', 'Bash'] as const;

const DENIED_TOOLS = ['WebFetch', 'WebSearch', 'Task'];

const MAX_TURNS = 40;

const shortHash = (value: string): string =>
  value.replace(/^0x/, '').slice(0, 8);

/** `gh pr create` prints the pull request URL on its own line. */
const parsePullRequestUrl = (stdout: string): string | null =>
  stdout.match(/https:\/\/github\.com\/\S+\/pull\/\d+/)?.[0] ?? null;

const git = (cwd: string, args: string[]) => run('git', args, { cwd });

/**
 * Agent 3 — repairs the fetcher and opens a pull request.
 *
 * The sequence is enforced here rather than asked for in the prompt. An agent that is *told* to
 * run the tests before pushing will usually do it; one that physically cannot push until the
 * harness has seen them pass, always will.
 *
 * Returns `null` when pull requests are disabled, which is the default. The agent still runs and
 * still edits its worktree, so the diff can be inspected, but nothing leaves the machine.
 */
export const runCodeFixer = async (
  verdict: Verdict,
): Promise<PullRequest | null> => {
  const config = readReconciliationConfig();

  if (!verdict.codeFix) {
    return null;
  }

  if (!config.allowPullRequests) {
    console.warn(
      `[codeFixer] RECONCILE_ALLOW_PR is not true; skipping. Would have addressed: ` +
        `${verdict.codeFix.file} — ${verdict.codeFix.rootCause}`,
    );

    return null;
  }

  const repoRoot = process.cwd();
  const branch = `fix/reconcile-${verdict.syncId}-${shortHash(
    verdict.dataFixes[0]?.hash ?? String(verdict.syncId),
  )}`;
  const worktree = await mkdtemp(join(tmpdir(), 'reconcile-'));
  const abortController = new AbortController();
  const timeout = setTimeout(
    () => abortController.abort(),
    config.agentTimeoutMs,
  );

  try {
    await git(repoRoot, ['worktree', 'add', '-b', branch, worktree, 'HEAD']);

    let summary = '';

    for await (const message of query({
      prompt: buildCodeFixerPrompt(verdict, verdict.codeFix),
      options: {
        model: 'claude-opus-5',
        // Scoping to the worktree is what keeps the agent off the working tree and off `main`.
        cwd: worktree,
        allowedTools: [...CODE_FIXER_TOOLS],
        disallowedTools: DENIED_TOOLS,
        canUseTool: denyUnlessExpected('codeFixer', CODE_FIXER_TOOLS),
        permissionMode: 'dontAsk',
        maxTurns: MAX_TURNS,
        settingSources: [],
        abortController,
      },
    })) {
      if (message.type === 'result' && message.subtype === 'success') {
        summary = message.result;
      }
    }

    const { stdout: status } = await git(worktree, ['status', '--porcelain']);

    if (status.trim() === '') {
      console.warn(
        '[codeFixer] agent made no changes; not opening a pull request',
      );

      return null;
    }

    // The gate. A failure here aborts before anything is pushed.
    await run('pnpm', ['lint'], { cwd: worktree });
    await run('pnpm', ['test'], { cwd: worktree });

    await git(worktree, ['add', '-A']);
    await git(worktree, [
      'commit',
      '-m',
      `fix: ${verdict.codeFix.rootCause.split('\n')[0].slice(0, 68)}`,
      '-m',
      `Found by reconciliation of sync ${verdict.syncId} (${verdict.address}).\n\n${summary}`,
    ]);
    await git(worktree, ['push', '-u', 'origin', branch]);

    const { stdout } = await run(
      'gh',
      [
        'pr',
        'create',
        '--base',
        'main',
        '--head',
        branch,
        '--title',
        `fix: ${verdict.codeFix.rootCause.split('\n')[0].slice(0, 68)}`,
        '--body',
        `Opened automatically by reconciliation of sync ${verdict.syncId}.\n\n` +
          `**Root cause**\n\n${verdict.codeFix.rootCause}\n\n` +
          `**Change**\n\n${summary}\n\n` +
          `🤖 Generated with [Claude Code](https://claude.com/claude-code)`,
      ],
      { cwd: worktree },
    );

    const url = parsePullRequestUrl(stdout);

    if (!url) {
      throw new ReconciliationError(
        'gh pr create did not return a pull request URL',
        stdout.slice(0, 200),
      );
    }

    return { url, summary };
  } catch (error) {
    if (abortController.signal.aborted) {
      throw new ReconciliationTimeoutError('Code fixer', config.agentTimeoutMs);
    }

    throw error;
  } finally {
    clearTimeout(timeout);
    await git(repoRoot, ['worktree', 'remove', '--force', worktree]).catch(
      () => undefined,
    );
    await rm(worktree, { recursive: true, force: true }).catch(() => undefined);
  }
};
