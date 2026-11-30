import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { findCitations } from '../src/citation.ts';
import { findManifests, type Manifest } from '../src/manifest.ts';
import { parseMarkdown } from '../src/markdown.ts';
import { createFsRepo, createVirtualRepo, REPO_ROOT } from '../src/repo.ts';
import { buildSite } from '../src/site.ts';

const OPTIONS = { commit: 'abc123', repo: 'owner/name' };
const BLOB = 'https://github.com/owner/name/blob/abc123';

function manifest(id: string, title = 'Feature'): Manifest {
  return {
    docs: [
      { owner: 'analyst', path: `docs/${id}/analyst.md` },
      { owner: 'developer', path: `docs/${id}/developer.md` }
    ],
    entry: `app/${id}/entry.ts`,
    exclude: [],
    id,
    include: [],
    prompts: [],
    recorded: { promptHash: null, sourceHash: null, verifiedCommit: null },
    root: `app/${id}`,
    title
  };
}

function site(analyst: string, developer = '# Developer\n') {
  const repo = createVirtualRepo({
    'docs/feature/analyst.md': analyst,
    'docs/feature/developer.md': developer
  });

  return buildSite(repo, [manifest('feature')], OPTIONS);
}

describe('buildSite', () => {
  test('writes an index and one page per doc, mirroring docs/', () => {
    assert.deepEqual([...site('# Analyst\n').keys()].sort(), [
      'feature/analyst.html',
      'feature/developer.html',
      'index.html'
    ]);
  });

  test('a citation links to the cited file on GitHub at the commit', () => {
    const page = site(
      'Saves in [onSubmit][dialog].\n\n[dialog]: ../../app/feature/dialog.component.ts\n'
    ).get('feature/analyst.html')!;

    assert.match(
      page,
      new RegExp(
        `<a href="${BLOB}/app/feature/dialog\\.component\\.ts">onSubmit</a>`
      )
    );
  });

  test('a template citation links the same way', () => {
    const page = site(
      '[quantity][html]\n\n[html]: ../../app/feature/dialog.html\n'
    ).get('feature/analyst.html')!;

    assert.match(page, new RegExp(`href="${BLOB}/app/feature/dialog\\.html"`));
  });

  test('a link to a doc on the site goes to its page', () => {
    const page = site('See [the developer view](developer.md#map).\n').get(
      'feature/analyst.html'
    )!;

    assert.match(page, /<a href="developer\.html#map">the developer view<\/a>/);
  });

  test('a link to another repo file goes to GitHub at the commit', () => {
    const page = site('See [the rules](../doc-rules.md).\n').get(
      'feature/analyst.html'
    )!;

    assert.match(page, new RegExp(`href="${BLOB}/docs/doc-rules\\.md"`));
  });

  test('absolute and in-page links are kept', () => {
    const page = site('[a](https://example.com/x) and [b](#flow)\n').get(
      'feature/analyst.html'
    )!;

    assert.match(page, /href="https:\/\/example\.com\/x"/);
    assert.match(page, /href="#flow"/);
  });

  test('a row reference stays plain text', () => {
    const page = site('1. Opens the dialog. [ACT-01, ACT-05]\n').get(
      'feature/analyst.html'
    )!;

    assert.match(page, /Opens the dialog\. \[ACT-01, ACT-05\]/);
  });

  test('renders GFM tables', () => {
    const page = site('| ID | Rule |\n| -- | ---- |\n| ACT-01 | x |\n').get(
      'feature/analyst.html'
    )!;

    assert.match(page, /<table>[\s\S]*<td>ACT-01<\/td>/);
  });

  test('every doc page carries the ID legend from the template', () => {
    for (const path of ['feature/analyst.html', 'feature/developer.html']) {
      const page = site('# Analyst\n').get(path)!;

      assert.match(page, /ACT-/, path);
      assert.match(page, /Q-/, path);
      assert.match(page, /DEV-/, path);
    }
  });

  test('a doc page names the commit it was built from', () => {
    const page = site('# Analyst\n').get('feature/analyst.html')!;

    assert.match(
      page,
      new RegExp(`href="https://github.com/owner/name/tree/abc123"`)
    );
  });

  test('the index links every doc of every feature', () => {
    const repo = createVirtualRepo({
      'docs/a/analyst.md': '# A\n',
      'docs/a/developer.md': '# A\n',
      'docs/b/analyst.md': '# B\n',
      'docs/b/developer.md': '# B\n'
    });
    const index = buildSite(
      repo,
      [manifest('a', 'Alpha'), manifest('b', 'Beta <dialog>')],
      OPTIONS
    ).get('index.html')!;

    for (const href of [
      'a/analyst.html',
      'a/developer.html',
      'b/analyst.html',
      'b/developer.html'
    ]) {
      assert.match(index, new RegExp(`href="${href}"`));
    }

    assert.match(index, /Alpha/);
    assert.match(index, /Beta &lt;dialog&gt;/);
  });

  test('every citation in the shipped docs renders as a link to it', () => {
    const repo = createFsRepo(REPO_ROOT);
    const manifests = findManifests(REPO_ROOT).map(({ manifest }) => manifest);
    const pages = buildSite(repo, manifests, OPTIONS);

    for (const doc of manifests.flatMap(({ docs }) => docs)) {
      const { definitions, units } = parseMarkdown(repo.readFile(doc.path)!);
      const cited = units
        .flatMap((unit) => findCitations(unit, doc.path, definitions))
        .flatMap((found) =>
          found.kind === 'citation' ? [found.citation] : []
        );
      const html = pages.get(doc.path.replace(/^docs\/|\.md$/g, '') + '.html')!;
      const links = html.match(/<a href="[^"]*\/blob\/abc123\/[^"]*">[^<]*</g);

      assert.ok(cited.length > 0, doc.path);
      assert.deepEqual(
        links?.map((link) => link.replace(/^.*\/blob\/abc123\/|<$/g, '')),
        cited.map(({ file, locator }) => `${file}">${locator}`),
        doc.path
      );
    }
  });

  test('a missing doc fails the build', () => {
    const repo = createVirtualRepo({ 'docs/feature/analyst.md': '# A\n' });

    assert.throws(
      () => buildSite(repo, [manifest('feature')], OPTIONS),
      /docs\/feature\/developer\.md/
    );
  });

  test('a doc outside docs/ fails the build', () => {
    const outside = manifest('feature');

    outside.docs[1].path = 'app/README.md';

    assert.throws(
      () =>
        buildSite(
          createVirtualRepo({
            'app/README.md': '# R\n',
            'docs/feature/analyst.md': '# A\n'
          }),
          [outside],
          OPTIONS
        ),
      /app\/README\.md is not inside docs/
    );
  });

  test('a link that leaves the repo fails the build', () => {
    assert.throws(
      () => site('[a](../../../outside.ts)\n'),
      /docs\/feature\/analyst\.md: \.\.\/\.\.\/\.\.\/outside\.ts points outside the repo/
    );
  });

  test('paths and the commit are escaped in attributes', () => {
    const repo = createVirtualRepo({
      'docs/feature/a"b.md': '# A\n',
      'docs/feature/developer.md': '# D\n'
    });
    const odd = manifest('feature');

    odd.docs[0].path = 'docs/feature/a"b.md';

    const pages = buildSite(repo, [odd], { ...OPTIONS, commit: 'abc"><x' });

    for (const html of pages.values()) {
      assert.doesNotMatch(html, /"><x|a"b\.html/);
    }
  });
});
