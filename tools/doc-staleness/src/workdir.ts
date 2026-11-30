import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';

// A regen run works in a folder of its own: the input files at their repo
// paths, and the docs it writes. The docs' relative links resolve there too.
export function writeWorkDir(
  dir: string,
  files: Map<string, string>,
  docs: string[]
) {
  for (const [path, content] of files) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }

  for (const path of docs) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
  }
}

// The docs the run left in its folder replace those in the repo. A doc it
// deleted is deleted, so the run's check sees what the run did.
export function copyDocsBack(dir: string, repoRoot: string, docs: string[]) {
  for (const path of docs) {
    const from = join(dir, path);
    const to = join(repoRoot, path);

    if (existsSync(from)) {
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, readFileSync(from));
    } else {
      rmSync(to, { force: true });
    }
  }
}
