import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative, resolve, sep } from 'node:path';

// Repo-relative paths use forward slashes everywhere, so hashes and manifests
// are the same on every platform
export interface Repo {
  root: string;
  readFile(path: string): string | undefined;
  fileExists(path: string): boolean;
  directoryExists(path: string): boolean;
  toRelative(absolutePath: string): string;
  toAbsolute(path: string): string;
}

export const REPO_ROOT = resolve(import.meta.dirname, '../../..');

export function createFsRepo(
  root: string,
  overlay: Record<string, string> = {}
): Repo {
  const toAbsolute = (path: string) => join(root, path);
  const toRelative = (absolutePath: string) =>
    relative(root, absolutePath).split(sep).join('/');

  return {
    root,
    toAbsolute,
    toRelative,
    directoryExists: (path) => {
      const absolutePath = resolve(root, path);

      return existsSync(absolutePath) && statSync(absolutePath).isDirectory();
    },
    fileExists: (path) => {
      const rel = toRelative(resolve(root, path));

      if (rel in overlay) {
        return true;
      }

      const absolutePath = resolve(root, path);

      return existsSync(absolutePath) && statSync(absolutePath).isFile();
    },
    readFile: (path) => {
      const rel = toRelative(resolve(root, path));

      if (rel in overlay) {
        return overlay[rel];
      }

      try {
        return readFileSync(resolve(root, path), 'utf8');
      } catch {
        return undefined;
      }
    }
  };
}

export function createVirtualRepo(files: Record<string, string>): Repo {
  const root = '/repo';
  const toRelative = (absolutePath: string) =>
    posix.relative(root, posix.resolve(root, absolutePath));

  return {
    root,
    toRelative,
    toAbsolute: (path) => posix.join(root, path),
    directoryExists: (path) => {
      const prefix = `${toRelative(path)}/`;

      return Object.keys(files).some((file) => file.startsWith(prefix));
    },
    fileExists: (path) => toRelative(path) in files,
    readFile: (path) => files[toRelative(path)]
  };
}
