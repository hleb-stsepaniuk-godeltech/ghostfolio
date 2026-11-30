import type { CheckResult, Problem } from './check.ts';
import type { UnsupportedClaim } from './review.ts';

// What one regen in CI produced, written by `cli.ts ci` and turned into the
// PR comment
export interface RegenReport {
  costUsd: number | null;
  // missing: no secret, as on a fork PR. rejected: the API refused it.
  credential: 'missing' | 'rejected' | null;
  id: string;
  // null when the run crashed before the mode was known
  mode: 'scratch' | 'update' | null;
  ok: boolean;
  problems: string[];
  // The change summary, the model's final message
  summary: string;
}

export interface CiResult {
  // Failing docs whose sources did not change, so regen cannot help
  broken: CheckResult[];
  reports: RegenReport[];
}

// A stale doc is regenerated, which also fixes its citations. A doc that
// fails with fresh sources needs a human, and holds back every regen: the
// run commits nothing then, so the regen would be paid for again next push.
export function triage(results: CheckResult[]) {
  const stale: string[] = [];
  const broken: CheckResult[] = [];

  for (const result of results) {
    if (result.problems.some(({ kind }) => kind === 'stale')) {
      stale.push(result.id);
    } else if (!result.ok) {
      broken.push(result);
    }
  }

  return { broken, stale: broken.length > 0 ? [] : stale };
}

export function credentialProblem(output: {
  api_error_status?: number;
  api_error_type?: string;
  is_error?: boolean;
}): 'rejected' | null {
  if (!output.is_error) {
    return null;
  }

  return [401, 403].includes(output.api_error_status ?? 0) ||
    ['authentication_error', 'permission_error'].includes(
      output.api_error_type ?? ''
    )
    ? 'rejected'
    : null;
}

export function formatProblem(problem: Problem) {
  const where = problem.doc
    ? `${problem.doc}${problem.line ? `:${problem.line}` : ''}: `
    : '';

  return `${problem.kind}: ${where}${problem.message}`;
}

const usd = (value: number) => `$${value.toFixed(2)}`;

function costLine(reports: { costUsd: number | null }[]) {
  const costs = reports.map(({ costUsd }) => costUsd);
  const known = costs.filter((cost): cost is number => cost !== null);
  const total = usd(known.reduce((sum, cost) => sum + cost, 0));

  if (known.length === costs.length) {
    return `Cost: ${total} (API-equivalent).`;
  }

  return known.length === 0
    ? 'Cost: unknown.'
    : `Cost: at least ${total} (API-equivalent), unknown for some docs.`;
}

const bullets = (lines: string[]) =>
  lines.map((line) => `- ${line}`).join('\n');

// The PR comment, or null when every doc was fresh
export function renderComment(result: CiResult, runUrl?: string) {
  const { broken, reports } = result;

  if (broken.length === 0 && reports.length === 0) {
    return null;
  }

  const footer = runUrl ? `\n\n[Workflow run](${runUrl})` : '';
  const missing = reports.filter(({ credential }) => credential === 'missing');
  const rejected = reports.some(({ credential }) => credential === 'rejected');

  if (rejected) {
    return `## Docs: setup problem

The Claude credential was rejected, so no doc was regenerated. This is a setup problem, not a problem with this PR. Generate a new token with \`claude setup-token\` and store it as the \`CLAUDE_CODE_OAUTH_TOKEN\` repo secret, then re-run this workflow.${footer}`;
  }

  if (missing.length > 0) {
    const commands = missing.flatMap(({ id }) => [
      `node tools/doc-staleness/src/cli.ts regen ${id}`,
      `node tools/doc-staleness/src/cli.ts record ${id}`
    ]);

    return `## Docs: no credential

This PR changes the code behind ${missing.map(({ id }) => `\`${id}\``).join(', ')}, but the run has no Claude credential. Fork PRs get no secrets. Regenerate the docs locally, commit them and push:

\`\`\`sh
${commands.join('\n')}
\`\`\`${footer}`;
  }

  const failed = reports.filter(({ ok }) => !ok);

  if (failed.length > 0 || broken.length > 0) {
    const sections = [
      ...failed.map(
        ({ id, mode, problems }) =>
          `### \`${id}\`, ${mode ? `${mode} run` : 'run crashed'}\n\n${bullets(problems)}`
      ),
      ...broken.map(
        ({ id, problems }) =>
          `### \`${id}\`, sources unchanged\n\nRegen cannot fix this, it needs a human.\n\n${bullets(problems.map(formatProblem))}`
      )
    ];

    return `## Docs: check failed, nothing was committed

${sections.join('\n\n')}

${reports.length > 0 ? costLine(reports) : ''}${footer}`.trimEnd();
  }

  const sections = reports.map(
    ({ id, mode, summary }) =>
      `<details open>\n<summary><code>${id}</code>, ${mode} run</summary>\n\n${summary.trim()}\n\n</details>`
  );

  return `## Docs updated

${sections.join('\n\n')}

${costLine(reports)}${footer}`;
}

// What one advisory review in CI produced, written by `cli.ts ci-review`
export interface CiReviewReport {
  costUsd: number | null;
  credential: 'missing' | 'rejected' | null;
  id: string;
  // Required items the reviewer did not check
  missing: string[];
  mode: 'full' | 'pr';
  ok: boolean;
  problems: string[];
  unsupported: UnsupportedClaim[];
}

export interface ReviewOutcome {
  // null when nothing was flagged
  comment: string | null;
  // Never remove: a PR-mode review sees only what changed since the last
  // bot commit, so a clean one does not clear an earlier flag. A human
  // removes the label once the flags are dealt with.
  label: 'add' | 'keep';
  warnings: string[];
}

export const NEEDS_HUMAN_LABEL = 'docs-needs-human';

const flagged = ({ missing, unsupported }: CiReviewReport) =>
  unsupported.length > 0 || missing.length > 0;

// The review is advice for a human and never fails the run. A doc with flags
// or unchecked items gets the label. A skipped or crashed review is no
// verdict, so it only warns. Nothing here removes the label.
export function reviewOutcome(
  reports: CiReviewReport[],
  runUrl?: string
): ReviewOutcome {
  const warnings = reports.flatMap((report) => {
    if (report.credential) {
      return [`review of ${report.id} skipped, credential ${report.credential}`];
    }

    return report.ok || flagged(report)
      ? []
      : [
          // One annotation line each: a no-JSON problem carries the whole
          // run output, which the log already has
          `review of ${report.id} did not finish: ${report.problems
            .map((problem) => problem.split('\n')[0])
            .join('; ')}`
        ];
  });
  const withFlags = reports.filter(flagged);
  const label = withFlags.length > 0 ? 'add' : 'keep';

  if (withFlags.length === 0) {
    return { comment: null, label, warnings };
  }

  const footer = runUrl ? `\n\n[Workflow run](${runUrl})` : '';
  const sections = withFlags.map(
    ({ id, missing, mode, unsupported }) =>
      `### \`${id}\`, ${mode} review\n\n${bullets([
        ...unsupported.map(
          ({ claim, item, reason }) => `\`${item}\`: ${claim}. ${reason}`
        ),
        ...missing.map((item) => `not checked: \`${item}\``)
      ])}`
  );

  return {
    comment: `## Docs review: needs a human

An independent review of the regenerated docs flagged the claims below. It is advice and never blocks the PR: one review misses some real errors and flags some non-errors. Check each against the code, fix the doc or dismiss the flag.

${sections.join('\n\n')}

${costLine(reports)}${footer}`,
    label,
    warnings
  };
}
