import { hashPrompts, hashSources } from './hash.ts';
import type { Manifest } from './manifest.ts';
import type { Repo } from './repo.ts';

// 'stale' needs a regen. 'error' needs a human: the source set itself cannot
// be computed. Citation and sentence checks (#3) add their own kinds here.
export interface Problem {
  kind: 'error' | 'stale';
  message: string;
}

export interface CheckResult {
  id: string;
  ok: boolean;
  problems: Problem[];
}

export function checkManifest(repo: Repo, manifest: Manifest): CheckResult {
  const problems: Problem[] = [];
  const { promptHash, sourceHash, verifiedCommit } = manifest.recorded;

  if (!sourceHash || !promptHash || !verifiedCommit) {
    problems.push({ kind: 'stale', message: 'never recorded' });
  } else {
    try {
      if (hashSources(repo, manifest) !== sourceHash) {
        problems.push({
          kind: 'stale',
          message: `source set changed since ${verifiedCommit}`
        });
      }
    } catch (error) {
      problems.push({ kind: 'error', message: (error as Error).message });
    }

    if (hashPrompts(repo, manifest) !== promptHash) {
      problems.push({
        kind: 'stale',
        message: `regen prompt or doc rules changed since ${verifiedCommit}`
      });
    }
  }

  return { id: manifest.id, ok: problems.length === 0, problems };
}

export function recordState(
  repo: Repo,
  manifest: Manifest,
  commit: string
): Manifest {
  return {
    ...manifest,
    recorded: {
      promptHash: hashPrompts(repo, manifest),
      sourceHash: hashSources(repo, manifest),
      verifiedCommit: commit
    }
  };
}
