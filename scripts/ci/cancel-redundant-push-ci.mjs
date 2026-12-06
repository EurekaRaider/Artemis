import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const ACTIVE_STATUSES = new Set(["queued", "in_progress", "waiting"]);
const REPOSITORY_PATTERN = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/u;
const SHA_PATTERN = /^[0-9a-f]{40}$/u;

function defaultRunGh(args) {
  return execFileSync("gh", args, {
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
  });
}

/**
 * Cancel in-progress push CI runs on the exact same commit when Release CI is
 * about to run the full ci.yml suite, avoiding macOS runner slot contention.
 */
export function cancelRedundantPushCi({
  repository,
  sha,
  currentRunId,
  runGh = defaultRunGh,
  log = (message) => console.log(message),
}) {
  if (!REPOSITORY_PATTERN.test(repository ?? "")) {
    throw new Error(`Invalid repository identifier: ${String(repository)}`);
  }
  if (!SHA_PATTERN.test(sha ?? "")) {
    throw new Error(`Invalid commit SHA: ${String(sha)}`);
  }
  const response = JSON.parse(
    runGh([
      "api",
      `repos/${repository}/actions/workflows/ci.yml/runs?head_sha=${sha}&event=push&per_page=20`,
    ]),
  );
  const runs = Array.isArray(response?.workflow_runs)
    ? response.workflow_runs
    : [];
  const cancelled = [];
  for (const run of runs) {
    if (
      !run ||
      run.event !== "push" ||
      run.head_sha !== sha ||
      !ACTIVE_STATUSES.has(run.status) ||
      (currentRunId !== undefined && String(run.id) === String(currentRunId))
    ) {
      continue;
    }
    const id = Number(run.id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    log(
      `Cancelling redundant push CI run ${String(id)} for ${sha.slice(0, 12)} (Release CI will run the full suite).`,
    );
    runGh([
      "api",
      "--method",
      "POST",
      `repos/${repository}/actions/runs/${String(id)}/cancel`,
    ]);
    cancelled.push(id);
  }
  if (cancelled.length === 0) {
    log(`No active push CI runs to cancel for ${sha.slice(0, 12)}.`);
  }
  return cancelled;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    cancelRedundantPushCi({
      repository: process.env.GITHUB_REPOSITORY,
      sha: process.env.HEAD_SHA,
      currentRunId: process.env.CURRENT_RUN_ID,
    });
  } catch (error) {
    // Best-effort speedup: never block a release if GitHub API lookup fails.
    console.log(
      `Skipping push CI deduplication: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
