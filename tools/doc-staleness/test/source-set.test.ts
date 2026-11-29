import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { computeSourceSet, describeSourceSet } from '../src/source-set.ts';
import { makeManifest, makeRepo } from './fixture.ts';

function sources(changes = {}, manifest = makeManifest()) {
  return describeSourceSet(computeSourceSet(makeRepo(changes), manifest));
}

function entry(file: string, changes = {}, manifest = makeManifest()) {
  return sources(changes, manifest).find((e) => e.file === file);
}

describe('source set', () => {
  test('follows local imports from the entry and hashes them in full', () => {
    assert.deepEqual(entry('app/feature/host.component.ts'), {
      file: 'app/feature/host.component.ts',
      mode: 'full'
    });
    assert.equal(entry('app/feature/dialog/dialog.component.ts')?.mode, 'full');
    assert.equal(entry('app/feature/dialog/types.ts')?.mode, 'full');
  });

  test('adds the template of each component but not its styles', () => {
    assert.equal(entry('app/feature/dialog/dialog.html')?.mode, 'full');
    assert.equal(entry('app/feature/dialog/dialog.scss'), undefined);
  });

  test('adds includes in full without following their imports', () => {
    assert.equal(entry('app/feature/routes.ts')?.mode, 'full');
    assert.equal(entry('app/feature/list-page.ts'), undefined);
  });

  test('drops out-of-scope paths even when imported', () => {
    const changes = {
      'app/feature/dialog/types.ts': `import { ImportDialog } from '../import-dialog/import';\nexport type Mode = ImportDialog;\n`
    };

    assert.equal(
      entry('app/feature/import-dialog/import.ts', changes),
      undefined
    );
  });

  test('resolves aliases and follows barrels to the real declaration', () => {
    assert.deepEqual(entry('lib/interfaces/activity.interface.ts'), {
      file: 'lib/interfaces/activity.interface.ts',
      mode: 'parts',
      parts: ['decl:Activity']
    });
    assert.equal(entry('lib/interfaces/index.ts'), undefined);
    assert.equal(entry('lib/interfaces/other.interface.ts'), undefined);
  });

  test('follows a renamed re-export through a local import', () => {
    assert.deepEqual(entry('lib/dtos/create.dto.ts')?.parts, [
      'decl:CreateDto'
    ]);
  });

  test('hashes only the imported declarations of a file outside the root', () => {
    assert.deepEqual(entry('lib/permissions.ts')?.parts, [
      'decl:hasPermission'
    ]);
  });

  test('narrows an injected class to the members called through this.<field>', () => {
    assert.deepEqual(entry('lib/services/data.service.ts')?.parts, [
      'member:DataService.fetchActivity'
    ]);
  });

  test('narrows a constructor-injected class the same way', () => {
    assert.deepEqual(entry('app/services/user.service.ts')?.parts, [
      'member:UserService.get'
    ]);
  });

  test('hashes an injected class whole when the field escapes', () => {
    const changes = {
      'app/feature/host.component.ts': `
import { DataService } from '@lib/services';
import { inject } from '@angular/core';

export class HostComponent {
  private readonly dataService = inject(DataService);

  public open() {
    return use(this.dataService);
  }
}
`
    };

    assert.deepEqual(entry('lib/services/data.service.ts', changes)?.parts, [
      'decl:DataService'
    ]);
  });

  test('hashes an injected class whole when it is also used as a value', () => {
    const changes = {
      'app/feature/host.component.ts': `
import { DataService } from '@lib/services';
import { inject } from '@angular/core';

export class HostComponent {
  private readonly dataService = inject(DataService);
  private readonly copy: DataService;

  public open() {
    return this.dataService.fetchActivity('1');
  }
}
`
    };

    assert.deepEqual(entry('lib/services/data.service.ts', changes)?.parts, [
      'decl:DataService'
    ]);
  });

  test('hashes an injected class whole when the template uses the field', () => {
    const changes = {
      'app/feature/dialog/dialog.html': '<p>{{ userService.get() }}</p>\n'
    };

    assert.deepEqual(entry('app/services/user.service.ts', changes)?.parts, [
      'decl:UserService'
    ]);
  });

  test('skips presentational components and i18n outside the root', () => {
    assert.equal(entry('ui/button/button.component.ts'), undefined);
    assert.equal(entry('ui/i18n.ts'), undefined);
  });

  test('skips packages from node_modules', () => {
    assert.equal(
      sources().some((e) => e.file.includes('angular')),
      false
    );
  });

  test('resolves generated prisma enums from the schema', () => {
    assert.deepEqual(entry('prisma/schema.prisma')?.parts, ['block:Type']);
  });

  test('fails on an import it cannot resolve', () => {
    const changes = {
      'app/feature/dialog/types.ts': `import { X } from '@lib/missing';\nexport type Mode = X;\n`
    };

    assert.throws(() => sources(changes), /Cannot resolve '@lib\/missing'/);
  });

  test('fails on a name the module does not declare', () => {
    const changes = {
      'app/feature/dialog/types.ts': `import { Nope } from '@lib/interfaces';\nexport type Mode = Nope;\n`
    };

    assert.throws(() => sources(changes), /'Nope' is not declared/);
  });

  test('fails on an unknown prisma block', () => {
    const changes = {
      'app/feature/dialog/types.ts': `import { Nope } from '@prisma-gen/enums';\nexport type Mode = Nope;\n`
    };

    assert.throws(
      () => sources(changes),
      /'Nope' is not a block in prisma\/schema.prisma/
    );
  });

  test('lists entries sorted by file', () => {
    const files = sources().map((e) => e.file);

    assert.deepEqual(files, [...files].sort());
  });
});

function hostWith(body: string, field = 'private readonly dataService') {
  return {
    'app/feature/host.component.ts': `
import { DataService } from '@lib/services';
import { inject } from '@angular/core';

export class HostComponent {
  ${field} = inject(DataService);

  public open() {
    this.dataService.fetchActivity('1');
${body}
  }
}
`
  };
}

describe('narrowing escapes', () => {
  const dataService = (changes: Record<string, string>) =>
    entry('lib/services/data.service.ts', changes)?.parts;

  test('hashes whole when the field is destructured from this', () => {
    assert.deepEqual(
      dataService(
        hostWith('const { dataService } = this; dataService.fetchUnused();')
      ),
      ['decl:DataService']
    );
  });

  test('hashes whole when this is aliased', () => {
    assert.deepEqual(
      dataService(
        hostWith('const self = this; self.dataService.fetchUnused();')
      ),
      ['decl:DataService']
    );
  });

  test('hashes whole when the field is not private', () => {
    assert.deepEqual(
      dataService(hostWith('', 'protected readonly dataService')),
      ['decl:DataService']
    );
    assert.deepEqual(dataService(hostWith('', 'dataService')), [
      'decl:DataService'
    ]);
  });

  test('hashes whole when the template names a field with a $', () => {
    const changes = {
      'app/feature/dialog/dialog.component.ts': `
import { Component, inject } from '@angular/core';
import { DataService } from '@lib/services';

@Component({ templateUrl: 'dialog.html' })
export class GfDialogComponent {
  private readonly ds$ = inject(DataService);

  public submit() {
    return this.ds$.fetchActivity('1');
  }
}
`,
      'app/feature/dialog/dialog.html': '<p>{{ ds$.fetchUnused() }}</p>\n'
    };

    assert.deepEqual(dataService(changes), ['decl:DataService']);
  });
});

describe('barrel resolution', () => {
  test('ignores a non-exported declaration with the same name', () => {
    const changes = {
      'lib/services/admin.service.ts': `class DataService {\n  public fetchActivity() {\n    return 0;\n  }\n}\nexport class AdminService {}\n`
    };

    assert.deepEqual(entry('lib/services/data.service.ts', changes)?.parts, [
      'member:DataService.fetchActivity'
    ]);
    assert.equal(entry('lib/services/admin.service.ts', changes), undefined);
  });

  test('prefers an explicit re-export over export *', () => {
    const changes = {
      'lib/services/index.ts': `export * from './admin.service';\nexport { DataService } from './data.service';\n`,
      'lib/services/admin.service.ts': `export class DataService {\n  public fetchActivity() {\n    return 0;\n  }\n}\n`
    };

    assert.equal(entry('lib/services/admin.service.ts', changes), undefined);
    assert.ok(entry('lib/services/data.service.ts', changes));
  });

  test('fails when two export * targets declare the name', () => {
    const changes = {
      'lib/services/admin.service.ts': `export class DataService {}\n`
    };

    assert.throws(() => sources(changes), /'DataService' is ambiguous/);
  });
});
