// Sequential Reviewer — implement → review → open PR loop
//
// This template drives a three-phase workflow per issue:
//   Phase 1 (Implement): A sonnet agent picks an open issue, works on it
//                        on a dedicated branch, commits the changes, and signals
//                        completion.
//   Phase 2 (Review):    A second sonnet agent reviews the branch diff and either
//                        approves it or makes corrections directly on the branch.
//   Phase 3 (Open PR):   The host opens a PR (linked to the issue via "Fixes #N")
//                        and stops. A human reviews and merges it, which closes
//                        the issue. This loop never merges.
//
// Both agent phases share a single sandbox created via createSandbox(), so the
// implementer and reviewer work on the same explicit branch. The PR phase runs
// on the host, against that same branch's worktree, using plain git/gh — nothing
// sandcastle-specific about opening a PR.
//
// Before each iteration, origin/main is fetched (without touching the host
// repo's own checked-out branch) and each sandbox forks from that ref, so any
// PR a human has merged since is what the next iteration's issue picks up against.
// After the sandbox closes (which removes the worktree once it's clean), a
// plain worktree is re-added under .sandcastle/worktrees/ so every ticket's
// checkout stays around to inspect, instead of vanishing.
//
// The outer loop repeats up to MAX_ITERATIONS times, processing one issue per
// iteration and stopping early once the backlog is exhausted (an implement
// phase that produces no commits). This is a middle-complexity option between
// the simple-loop (no review gate) and the parallel-planner (concurrent
// execution with a planning phase).
//
// Usage:
//   npx tsx .sandcastle/main.mts
// Or add to package.json:
//   "scripts": { "sandcastle": "npx tsx .sandcastle/main.mts" }

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as sandcastle from '@ai-hero/sandcastle';
import { docker } from '@ai-hero/sandcastle/sandboxes/docker';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

// Maximum number of implement→review→open-PR cycles to run before stopping.
// Each cycle works on one issue. Raise this to process more issues per run.
const MAX_ITERATIONS = 10;

// Hooks run inside the sandbox before the agent starts each iteration.
// This repo is a Yarn 4 workspace (see packageManager in package.json) — use
// yarn, not npm, so the lockfile and node-modules linker settings are honored.
// yarn install also re-resolves any platform-specific optional deps for
// Linux, since copyToWorktree below copies node_modules from the (likely
// macOS) host.
const hooks = {
  sandbox: { onSandboxReady: [{ command: 'yarn install' }] },
};

// Copy node_modules from the host into the worktree before each sandbox
// starts. Avoids a full npm install from scratch; the hook above handles
// platform-specific binaries and any packages added since the last copy.
const copyToWorktree = ['node_modules'];

// ---------------------------------------------------------------------------
// Host-side git/gh helpers
// ---------------------------------------------------------------------------

// Runs a command, capturing and returning trimmed stdout. Throws on non-zero exit.
function capture(command: string, args: string[], cwd?: string): string {
  return execFileSync(command, args, { cwd, encoding: 'utf8' }).trim();
}

// Runs a command with output streamed straight to this process's stdio, so a
// long-running command (pushing, waiting on CI) stays visible in the log
// instead of appearing all at once at the end. Throws on non-zero exit.
function stream(command: string, args: string[], cwd?: string, timeout?: number): void {
  execFileSync(command, args, { cwd, stdio: 'inherit', timeout });
}

// Reads the issue number the implementer recorded, if any. Returns undefined
// if the file is missing or doesn't contain a bare issue number — the
// implementer may have found nothing actionable to attach a PR to.
function readRecordedIssueNumber(worktreePath: string): string | undefined {
  const issueFile = join(worktreePath, '.sandcastle', '.current-issue-number');
  if (!existsSync(issueFile)) return undefined;
  const contents = readFileSync(issueFile, 'utf8').trim();
  return /^\d+$/.test(contents) ? contents : undefined;
}

// Opens a PR for `branch` linked to `issueNumber` and stops there: a human
// reviews and merges it. Then removes the issue's `Sandcastle` label, since
// the issue stays open until that merge and the next iteration would
// otherwise pick it up again. A human re-adds the label if the PR is closed
// without merging.
async function openPullRequest(branch: string, issueNumber: string, cwd: string): Promise<void> {
  stream('git', ['push', '-u', 'origin', branch], cwd);

  const issueTitle = capture('gh', ['issue', 'view', issueNumber, '--json', 'title', '--jq', '.title'], cwd);
  const prBody = `Implemented and reviewed by Sandcastle.\n\nFixes #${issueNumber}`;
  const prUrl = capture(
    'gh',
    ['pr', 'create', '--title', issueTitle, '--body', prBody, '--base', 'main', '--head', branch],
    cwd
  );
  console.log(`PR opened: ${prUrl}, linked to issue #${issueNumber}. A human reviews and merges it.`);

  capture('gh', ['issue', 'edit', issueNumber, '--remove-label', 'Sandcastle'], cwd);
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------

for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
  console.log(`\n=== Iteration ${iteration}/${MAX_ITERATIONS} ===\n`);

  // Update the remote-tracking ref for `main` before branching off it, so this
  // iteration's issue is picked against whatever a human has merged since
  // (if anything). Deliberately doesn't touch the host repo's own
  // checked-out branch/HEAD — checking out `main` there would collide with
  // any other worktree already sitting on `main` (git disallows the same
  // branch checked out twice), and would disrupt whatever the human has
  // checked out locally while this loop runs unattended.
  stream('git', ['fetch', 'origin', 'main']);

  // Generate a unique branch name for this iteration.
  const branch = `sandcastle/sequential-reviewer/${Date.now()}`;

  // Create a single sandbox that both the implementer and reviewer share.
  // This gives both agents a real, named branch that persists across phases.
  // baseBranch forks off the just-fetched origin/main rather than whatever
  // the host repo happens to have checked out.
  const sandbox = await sandcastle.createSandbox({
    branch,
    baseBranch: 'origin/main',
    sandbox: docker(),
    hooks,
    copyToWorktree,
  });

  try {
    // -----------------------------------------------------------------------
    // Phase 1: Implement
    //
    // A sonnet agent picks the next open issue, writes the
    // implementation (using RGR: Red → Green → Repeat → Refactor), and
    // commits the result.
    //
    // The agent signals completion via <promise>COMPLETE</promise> when done.
    // -----------------------------------------------------------------------
    // One iteration so each outer pass implements a single issue on its own
    // branch, then hands it to the reviewer. A higher value lets the agent
    // drain the whole backlog onto this one branch in a single pass, which
    // defeats the per-issue review.
    const implement = await sandbox.run({
      name: 'implementer',
      maxIterations: 1,
      agent: sandcastle.claudeCode('claude-sonnet-5'),
      promptFile: './.sandcastle/implement-prompt.md',
    });

    if (!implement.commits.length) {
      // No commits means the backlog is empty or every remaining issue is
      // blocked — there is nothing left to implement or review, so stop.
      console.log('Implementation agent made no commits. Stopping.');
      break;
    }

    console.log(`\nImplementation complete on branch: ${branch}`);
    console.log(`Commits: ${implement.commits.length}`);

    // -----------------------------------------------------------------------
    // Phase 2: Review
    //
    // A second sonnet agent reviews the diff of the branch produced by
    // Phase 1. It uses the {{BRANCH}} prompt argument to inspect the right
    // branch, and either approves or makes corrections directly on the branch.
    // -----------------------------------------------------------------------
    await sandbox.run({
      name: 'reviewer',
      maxIterations: 1,
      agent: sandcastle.claudeCode('claude-opus-5'),
      promptFile: './.sandcastle/review-prompt.md',
      promptArgs: {
        BRANCH: branch,
      },
    });

    console.log('\nReview complete.');

    // -----------------------------------------------------------------------
    // Phase 3: Open PR
    //
    // Open a PR linked to whichever issue the implementer recorded, and stop.
    // A human merges it; GitHub's own "Fixes #N" issue linking closes the
    // issue as a side effect of that merge — nothing here calls
    // `gh issue close` directly.
    // -----------------------------------------------------------------------
    const issueNumber = readRecordedIssueNumber(sandbox.worktreePath);
    if (!issueNumber) {
      console.log(
        'No issue number recorded by the implementer (missing or malformed .sandcastle/.current-issue-number) — skipping the PR for this branch.'
      );
    } else {
      await openPullRequest(branch, issueNumber, sandbox.worktreePath);
    }
  } finally {
    // Tear down the sandbox's container. If the worktree was clean, this also
    // removes the on-disk checkout — re-add a plain one (no container behind
    // it) so the ticket's work stays around to inspect.
    const { preservedWorktreePath } = await sandbox.close();
    if (!preservedWorktreePath) {
      stream('git', ['worktree', 'add', join('.sandcastle/worktrees', branch), branch]);
    }
  }
}

console.log('\nAll done.');
