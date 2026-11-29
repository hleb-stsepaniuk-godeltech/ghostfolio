import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type DocOwner = 'analyst' | 'developer';

export interface Manifest {
  id: string;
  title: string;
  // Repo-relative folder. Files in it are hashed in full
  root: string;
  // Repo-relative file inside root where the import walk starts
  entry: string;
  docs: { owner: DocOwner; path: string }[];
  // Hashed in full, their imports are not followed
  include: string[];
  // Never part of the source set, even when imported
  exclude: string[];
  // Regen prompt and shared doc rules. A change makes the docs stale
  prompts: string[];
  recorded: {
    promptHash: string | null;
    sourceHash: string | null;
    verifiedCommit: string | null;
  };
}

export const DOCS_DIR = 'docs';
export const MANIFEST_FILE = 'manifest.json';

export function isInside(path: string, folder: string) {
  return path === folder || path.startsWith(`${folder.replace(/\/$/, '')}/`);
}

export function parseManifest(json: string, source: string): Manifest {
  const fail = (message: string): never => {
    throw new Error(`${source}: ${message}`);
  };

  let data: Record<string, unknown>;

  try {
    data = JSON.parse(json);
  } catch (error) {
    return fail(`invalid JSON (${(error as Error).message})`);
  }

  for (const key of ['id', 'title', 'root', 'entry']) {
    if (typeof data[key] !== 'string' || data[key] === '') {
      fail(`${key} must be a string`);
    }
  }

  for (const key of ['include', 'exclude', 'prompts']) {
    const value = data[key];

    if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
      fail(`${key} must be a list of paths`);
    }
  }

  const docs = data.docs as Manifest['docs'];
  const owners = Array.isArray(docs)
    ? docs.map((doc) => doc?.owner).sort()
    : [];

  if (
    owners.length !== 2 ||
    owners[0] !== 'analyst' ||
    owners[1] !== 'developer' ||
    docs.some((doc) => typeof doc.path !== 'string')
  ) {
    fail('docs needs one analyst doc and one developer doc');
  }

  const recorded = data.recorded as Manifest['recorded'];

  if (
    typeof recorded !== 'object' ||
    recorded === null ||
    ['promptHash', 'sourceHash', 'verifiedCommit'].some((key) => {
      const value = (recorded as Record<string, unknown>)[key];

      return value !== null && typeof value !== 'string';
    })
  ) {
    fail('recorded needs promptHash, sourceHash and verifiedCommit');
  }

  const manifest = data as unknown as Manifest;

  if (!isInside(manifest.entry, manifest.root)) {
    fail('entry must be inside root');
  }

  return manifest;
}

export function loadManifest(path: string) {
  return parseManifest(readFileSync(path, 'utf8'), path);
}

export function saveManifest(path: string, manifest: Manifest) {
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
}

// One manifest per feature, at docs/<feature>/manifest.json
export function findManifests(repoRoot: string) {
  const docsDir = join(repoRoot, DOCS_DIR);

  if (!existsSync(docsDir)) {
    return [];
  }

  return readdirSync(docsDir, { withFileTypes: true })
    .filter((dirent) => dirent.isDirectory())
    .map((dirent) => join(docsDir, dirent.name, MANIFEST_FILE))
    .filter((path) => existsSync(path))
    .sort()
    .map((path) => ({ manifest: loadManifest(path), path }));
}
