import { checkDoc } from './doc-checks.ts';
import { hashPrompts, hashSources } from './hash.ts';
import type { Manifest } from './manifest.ts';
import { checkQuotes } from './quotes.ts';
import type { Repo } from './repo.ts';
import { CitationResolver } from './resolvers.ts';

// 'stale' needs a regen. 'error' needs a human: the source set or a doc
// cannot be read. 'citation', 'sentence', 'format' and 'quote' point at a doc or its quote
// file.
export interface Problem {
  doc?: string;
  kind: 'citation' | 'error' | 'format' | 'quote' | 'sentence' | 'stale';
  line?: number;
  message: string;
}

export interface CheckResult {
  id: string;
  ok: boolean;
  problems: Problem[];
}

export interface Staleness {
  neverRecorded: boolean;
  promptsChanged: boolean;
  sourcesChanged: boolean;
  // The source set could not be hashed
  error?: string;
}

export function getStaleness(repo: Repo, manifest: Manifest): Staleness {
  const { promptHash, sourceHash, verifiedCommit } = manifest.recorded;

  if (!sourceHash || !promptHash || !verifiedCommit) {
    return {
      neverRecorded: true,
      promptsChanged: false,
      sourcesChanged: false
    };
  }

  const staleness: Staleness = {
    neverRecorded: false,
    promptsChanged: hashPrompts(repo, manifest) !== promptHash,
    sourcesChanged: false
  };

  try {
    staleness.sourcesChanged = hashSources(repo, manifest) !== sourceHash;
  } catch (error) {
    staleness.error = (error as Error).message;
  }

  return staleness;
}

// docsOnly skips staleness, for the regen self-check: the docs are being
// rewritten, so only their citations and format are meaningful yet
export function checkManifest(
  repo: Repo,
  manifest: Manifest,
  { docsOnly = false }: { docsOnly?: boolean } = {}
): CheckResult {
  const problems: Problem[] = [];

  if (!docsOnly) {
    const { verifiedCommit } = manifest.recorded;
    const staleness = getStaleness(repo, manifest);

    if (staleness.neverRecorded) {
      problems.push({ kind: 'stale', message: 'never recorded' });
    }

    if (staleness.error) {
      problems.push({ kind: 'error', message: staleness.error });
    }

    if (staleness.sourcesChanged) {
      problems.push({
        kind: 'stale',
        message: `source set changed since ${verifiedCommit}`
      });
    }

    if (staleness.promptsChanged) {
      problems.push({
        kind: 'stale',
        message: `regen prompt or doc rules changed since ${verifiedCommit}`
      });
    }
  }

  const resolver = new CitationResolver(repo);

  for (const doc of manifest.docs) {
    problems.push(
      ...checkDoc(repo, resolver, doc),
      ...checkQuotes(repo, resolver, doc)
    );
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
