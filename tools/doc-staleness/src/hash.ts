import { createHash } from 'node:crypto';

import type { Manifest } from './manifest.ts';
import type { Repo } from './repo.ts';
import { computeSourceSet, type SourceSet } from './source-set.ts';

function sha256(text: string) {
  return createHash('sha256').update(text).digest('hex');
}

function normalize(text: string) {
  return text.replace(/\r\n/g, '\n');
}

export function hashSourceSet(repo: Repo, sourceSet: SourceSet) {
  const lines: string[] = [];

  for (const [file, entry] of sourceSet) {
    if (entry.full) {
      lines.push(`${file}\tfull\t${sha256(normalize(repo.readFile(file)!))}`);

      continue;
    }

    for (const [part, text] of entry.parts) {
      lines.push(`${file}\t${part}\t${sha256(normalize(text))}`);
    }
  }

  return sha256(lines.sort().join('\n'));
}

export function hashSources(repo: Repo, manifest: Manifest) {
  return hashSourceSet(repo, computeSourceSet(repo, manifest));
}

// A missing prompt file hashes as absent, so docs can be recorded before the
// regen prompt exists and turn stale once it is added
export function hashPrompts(repo: Repo, manifest: Manifest) {
  const lines = manifest.prompts.map((path) => {
    const content = repo.readFile(path);

    return `${path}\t${content === undefined ? 'absent' : sha256(normalize(content))}`;
  });

  return sha256(lines.sort().join('\n'));
}
