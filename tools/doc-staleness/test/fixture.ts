import type { Manifest } from '../src/manifest.ts';
import { createVirtualRepo } from '../src/repo.ts';

export const TSCONFIG = JSON.stringify({
  compilerOptions: {
    module: 'esnext',
    moduleResolution: 'bundler',
    paths: {
      '@app/*': ['./app/*'],
      '@lib/*': ['./lib/*'],
      '@ui/*': ['./ui/*'],
      '@prisma-gen/enums': ['./prisma/generated/enums'],
      '@prisma-gen/browser': ['./prisma/generated/browser']
    }
  }
});

// A small repo: the feature lives in app/feature, business code in lib/,
// presentational code in ui/, enums in prisma/schema.prisma
export const BASE_FILES: Record<string, string> = {
  'tsconfig.base.json': TSCONFIG,
  'app/feature/host.component.ts': `
import { DataService } from '@lib/services';
import { Activity } from '@lib/interfaces';
import { hasPermission } from '@lib/permissions';
import { inject } from '@angular/core';
import { GfDialogComponent } from './dialog/dialog.component';

export class HostComponent {
  private readonly dataService = inject(DataService);

  public open(activity: Activity) {
    if (hasPermission()) {
      this.dataService.fetchActivity(activity.id);
    }
    return GfDialogComponent;
  }
}
`,
  'app/feature/dialog/dialog.component.ts': `
import { Component } from '@angular/core';
import { CreateDto } from '@lib/dtos';
import { Type } from '@prisma-gen/enums';
import { GfButtonComponent } from '@ui/button';
import { translate } from '@ui/i18n';
import { UserService } from '@app/services/user.service';
import { Mode } from './types';

@Component({
  imports: [GfButtonComponent],
  styleUrls: ['./dialog.scss'],
  templateUrl: 'dialog.html'
})
export class GfDialogComponent {
  constructor(private userService: UserService) {}

  public submit(dto: CreateDto, mode: Mode) {
    this.userService.get();
    return [dto, mode, Type.BUY, translate('x')];
  }
}
`,
  'app/feature/dialog/dialog.html': `<form [formGroup]="form" (ngSubmit)="submit(form.value, mode)">
  @if (mode === 'create') {
    <div class="mb-3" [class.d-none]="type === 'VALUABLE'">
      <input formControlName="quantity" type="number" />
    </div>
  } @else {
    <input formControlName="comment" />
  }
  @switch (type) {
    @case ('FEE') {
      <input formControlName="fee" />
    }
  }
  <button type="button" (click)="cancel()">Cancel</button>
</form>
`,
  'app/feature/dialog/dialog.scss': '.form { color: red; }\n',
  'app/feature/dialog/types.ts': `export type Mode = 'create' | 'update';\n`,
  'app/feature/routes.ts': `
import { ListPage } from './list-page';
export const routes = [{ component: ListPage, data: { mode: 'create' } }];
`,
  'app/feature/list-page.ts': `export class ListPage {}\n`,
  'app/feature/import-dialog/import.ts': `export class ImportDialog {}\n`,
  'app/services/user.service.ts': `
export class UserService {
  public get() {
    return 'user';
  }

  public remove() {
    return 'removed';
  }
}
`,
  'lib/services/index.ts': `export * from './admin.service';\nexport * from './data.service';\n`,
  'lib/services/admin.service.ts': `export class AdminService {}\n`,
  'lib/services/data.service.ts': `
export class DataService {
  public fetchActivity(id: string) {
    return id;
  }

  public fetchUnused() {
    return 'unused';
  }
}
`,
  'lib/interfaces/index.ts': `export type { Activity } from './activity.interface';\nexport type { Other } from './other.interface';\n`,
  'lib/interfaces/activity.interface.ts': `export interface Activity {\n  id: string;\n}\n`,
  'lib/interfaces/other.interface.ts': `export interface Other {\n  x: number;\n}\n`,
  'lib/permissions.ts': `
export function hasPermission() {
  return true;
}

export const permissions = { create: 'create' };
`,
  'lib/dtos/index.ts': `import { CreateDto as Dto } from './create.dto';\nexport { Dto as CreateDto };\n`,
  'lib/dtos/create.dto.ts': `
export class CreateDto {
  public name: string;

  public helper() {
    return 1;
  }
}
`,
  'ui/button/index.ts': `export * from './button.component';\n`,
  'ui/button/button.component.ts': `
import { Component } from '@angular/core';

@Component({ selector: 'gf-button', template: '' })
export class GfButtonComponent {}
`,
  'docs/feature/analyst.md': `# Feature

## Rules

| ID | Rule | Source |
| --- | --- | --- |
| ACT-01 | Quantity is hidden for valuables. | [quantity][dialog-html] |
| ACT-02 | Retired: merged into ACT-01. | |

[dialog-html]: ../../app/feature/dialog/dialog.html
`,
  'docs/feature/developer.md': `# Feature

## Gotchas

- DEV-01. Submit returns the buy type. [GfDialogComponent.submit][dialog]

[dialog]: ../../app/feature/dialog/dialog.component.ts
`,
  'docs/feature/analyst.quotes.json': `[
  {"row": "ACT-01", "symbol": "quantity", "label": "dialog-html", "quote": "formControlName=\\"quantity\\""}
]
`,
  'docs/feature/developer.quotes.json': `[
  {"row": "Gotchas", "symbol": "GfDialogComponent.submit", "label": "dialog", "quote": "Type.BUY"}
]
`,
  'ui/i18n.ts': `export function translate(key: string) {\n  return key;\n}\n`,
  'prisma/schema.prisma': `
model Tag {
  id String @id
}

enum AssetClass {
  EQUITY
}

enum Type {
  BUY
  SELL
}
`
};

export function makeManifest(overrides: Partial<Manifest> = {}): Manifest {
  return {
    id: 'feature',
    title: 'Feature',
    root: 'app/feature',
    entry: 'app/feature/host.component.ts',
    docs: [
      { owner: 'analyst', path: 'docs/feature/analyst.md' },
      { owner: 'developer', path: 'docs/feature/developer.md' }
    ],
    include: ['app/feature/routes.ts'],
    exclude: ['app/feature/import-dialog'],
    prompts: ['prompts/regen.md', 'prompts/rules.md'],
    recorded: { promptHash: null, sourceHash: null, verifiedCommit: null },
    ...overrides
  };
}

export function makeRepo(changes: Record<string, string | null> = {}) {
  const files = { ...BASE_FILES };

  for (const [path, content] of Object.entries(changes)) {
    if (content === null) {
      delete files[path];
    } else {
      files[path] = content;
    }
  }

  return createVirtualRepo(files);
}

export function edit(path: string, from: string, to: string) {
  const content = BASE_FILES[path];

  if (!content.includes(from)) {
    throw new Error(`Fixture ${path} does not contain ${from}`);
  }

  return { [path]: content.replace(from, to) };
}
