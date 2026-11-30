import { Marked, type Tokens } from 'marked';
import { posix } from 'node:path';

import { linkTargetFile } from './citation.ts';
import { DOCS_DIR, isInside, type Manifest } from './manifest.ts';
import type { Repo } from './repo.ts';

// The static docs site: each manifest doc rendered to one page, plus an index.
// Citations and other repo links go to GitHub, pinned to the built commit.
export interface SiteOptions {
  commit: string;
  // owner/name on github.com
  repo: string;
}

const OWNER_TITLES = { analyst: 'Analyst view', developer: 'Developer view' };

// The docs carry no header text of their own, so the legend lives here
const LEGEND = `<dl class="legend">
  <dt>ACT-NN</dt><dd>A rule the analyst doc states, backed by the code it cites.</dd>
  <dt>Q-NN</dt><dd>Behaviour the code has today that an analyst should confirm.</dd>
  <dt>DEV-NN</dt><dd>A developer invariant or gotcha: what breaks when the code changes without it.</dd>
</dl>
<p class="legend-note">Linked names are citations. Each opens the cited file on GitHub at the commit this site was built from.</p>`;

const STYLE = `
  :root { color-scheme: light dark; --fg: #1f2328; --bg: #ffffff; --muted: #59636e; --line: #d1d9e0; --link: #0969da; --head: #f6f8fa; }
  @media (prefers-color-scheme: dark) { :root { --fg: #e6edf3; --bg: #0d1117; --muted: #9198a1; --line: #3d444d; --link: #4493f8; --head: #151b23; } }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 72rem; margin: 0 auto; padding: 1.5rem 1rem 4rem; }
  nav { font-size: .875rem; color: var(--muted); margin-bottom: 1rem; }
  a { color: var(--link); }
  table { border-collapse: collapse; display: block; overflow-x: auto; margin: 1rem 0; }
  th, td { border: 1px solid var(--line); padding: .35rem .6rem; vertical-align: top; text-align: left; }
  th { background: var(--head); }
  code { font-size: .875em; background: var(--head); padding: .1em .3em; border-radius: 4px; }
  .legend { display: grid; grid-template-columns: max-content 1fr; gap: .25rem 1rem; margin: 0; font-size: .875rem; }
  .legend dt { font-weight: 600; } .legend dd { margin: 0; }
  .legend-note, footer { font-size: .875rem; color: var(--muted); }
  aside { border: 1px solid var(--line); border-radius: 6px; padding: .75rem 1rem; margin-bottom: 1.5rem; }
`;

export function buildSite(
  repo: Repo,
  manifests: Manifest[],
  options: SiteOptions
): Map<string, string> {
  const pages = new Map<string, string>();
  const docPaths = new Set(
    manifests.flatMap((manifest) => manifest.docs.map((doc) => doc.path))
  );

  for (const manifest of manifests) {
    for (const doc of manifest.docs) {
      const markdown = repo.readFile(doc.path);

      if (markdown === undefined) {
        throw new Error(`${manifest.id}: ${doc.path} does not exist`);
      }

      // Its page would land outside the site
      if (!isInside(doc.path, DOCS_DIR)) {
        throw new Error(
          `${manifest.id}: ${doc.path} is not inside ${DOCS_DIR}/`
        );
      }

      const out = pagePath(doc.path);
      const body = renderDoc(markdown, doc.path, docPaths, options);

      pages.set(
        out,
        page({
          body: `<aside>${LEGEND}</aside>\n${body}`,
          options,
          root: posix.relative(posix.dirname(out), '.') || '.',
          title: `${manifest.title}: ${OWNER_TITLES[doc.owner]}`
        })
      );
    }
  }

  const list = manifests
    .map(
      (manifest) =>
        `<li>${escapeHtml(manifest.title)}<ul>${manifest.docs
          .map(
            (doc) =>
              `<li><a href="${escapeHtml(pagePath(doc.path))}">${OWNER_TITLES[doc.owner]}</a></li>`
          )
          .join('')}</ul></li>`
    )
    .join('\n');

  pages.set(
    'index.html',
    page({
      body: `<h1>Feature docs</h1>\n<ul>\n${list}\n</ul>`,
      options,
      root: '.',
      title: 'Feature docs'
    })
  );

  return pages;
}

// docs/<feature>/<owner>.md is served at <feature>/<owner>.html
function pagePath(docPath: string) {
  return posix.relative(DOCS_DIR, docPath).replace(/\.md$/, '.html');
}

function renderDoc(
  markdown: string,
  docPath: string,
  docPaths: Set<string>,
  options: SiteOptions
) {
  const blob = `${repoUrl(options)}/blob/${options.commit}`;
  const marked = new Marked({
    gfm: true,
    walkTokens: (token) => {
      if (token.type === 'link') {
        const link = token as Tokens.Link;

        link.href = rewriteHref(link.href, docPath, docPaths, blob);
      }
    }
  });

  return marked.parse(markdown, { async: false });
}

function rewriteHref(
  href: string,
  docPath: string,
  docPaths: Set<string>,
  blob: string
) {
  // In-page, rooted or with a scheme: not a repo-relative path
  if (/^#|^\/|^[a-z][a-z\d+.-]*:/i.test(href)) {
    return href;
  }

  const file = linkTargetFile(docPath, href);
  const suffix = /[#?].*$/.exec(href)?.[0] ?? '';

  // Would be a dead link on the site
  if (file.startsWith('..')) {
    throw new Error(`${docPath}: ${href} points outside the repo`);
  }

  if (docPaths.has(file)) {
    return (
      posix.relative(posix.dirname(pagePath(docPath)), pagePath(file)) + suffix
    );
  }

  return `${blob}/${file}${suffix}`;
}

function repoUrl({ repo }: SiteOptions) {
  return `https://github.com/${repo}`;
}

function page({
  body,
  options,
  root,
  title
}: {
  body: string;
  options: SiteOptions;
  root: string;
  title: string;
}) {
  const tree = `${repoUrl(options)}/tree/${options.commit}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<nav><a href="${escapeHtml(root)}/index.html">Feature docs</a></nav>
${body}
<footer>Built from <a href="${escapeHtml(tree)}">${escapeHtml(options.commit.slice(0, 12))}</a>.</footer>
</main>
</body>
</html>
`;
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
