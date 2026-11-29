import ts from 'typescript';

import type { Repo } from './repo.ts';

export const TSCONFIG = 'tsconfig.base.json';

export type ResolvedModule =
  | { kind: 'external' }
  | { kind: 'file'; file: string }
  | { kind: 'generated'; target: string }
  | { kind: 'unresolved' };

export interface Declaration {
  file: string;
  name: string;
  // Overloaded functions have one node per signature
  nodes: ts.Node[];
  sourceFile: ts.SourceFile;
}

// Resolves modules and declarations the way the TypeScript compiler does,
// with the path aliases of tsconfig.base.json
export class TsResolver {
  private readonly aliases: { pattern: RegExp; targets: string[] }[];
  private readonly host: ts.ModuleResolutionHost;
  private readonly options: ts.CompilerOptions;
  private readonly repo: Repo;
  private readonly sourceFiles = new Map<string, ts.SourceFile>();

  public constructor(repo: Repo) {
    this.repo = repo;

    const configText = repo.readFile(TSCONFIG);

    if (configText === undefined) {
      throw new Error(`${TSCONFIG} not found`);
    }

    const { config, error } = ts.parseConfigFileTextToJson(
      TSCONFIG,
      configText
    );

    if (error) {
      throw new Error(
        `${TSCONFIG}: ${ts.flattenDiagnosticMessageText(error.messageText, '\n')}`
      );
    }

    const paths: Record<string, string[]> = config.compilerOptions?.paths ?? {};

    this.aliases = Object.entries(paths).map(([key, targets]) => {
      const escaped = key.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

      return {
        pattern: new RegExp(`^${escaped.replace('*', '(.*)')}$`),
        targets
      };
    });

    this.options = {
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      paths,
      pathsBasePath: repo.root,
      resolveJsonModule: true
    } as ts.CompilerOptions;

    this.host = {
      directoryExists: (path) => repo.directoryExists(path),
      fileExists: (path) => repo.fileExists(path),
      readFile: (path) => repo.readFile(path)
    };
  }

  public getSourceFile(file: string) {
    let sourceFile = this.sourceFiles.get(file);

    if (!sourceFile) {
      const text = this.repo.readFile(file);

      if (text === undefined) {
        throw new Error(`${file} not found`);
      }

      sourceFile = ts.createSourceFile(
        file,
        text,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TS
      );
      this.sourceFiles.set(file, sourceFile);
    }

    return sourceFile;
  }

  public resolveModule(specifier: string, fromFile: string): ResolvedModule {
    const alias = this.matchAlias(specifier);

    if (!specifier.startsWith('.') && !alias) {
      return { kind: 'external' };
    }

    if (alias && alias.startsWith('prisma/generated/')) {
      return { kind: 'generated', target: alias };
    }

    const { resolvedModule } = ts.resolveModuleName(
      specifier,
      this.repo.toAbsolute(fromFile),
      this.options,
      this.host
    );

    if (!resolvedModule) {
      return { kind: 'unresolved' };
    }

    if (resolvedModule.isExternalLibraryImport) {
      return { kind: 'external' };
    }

    return {
      file: this.repo.toRelative(resolvedModule.resolvedFileName),
      kind: 'file'
    };
  }

  // Finds where a name exported by a module is declared, following
  // re-exports through barrel files. Like TypeScript, a declaration counts
  // only when exported, an explicit re-export shadows export *, and a name
  // two export * targets both provide is ambiguous.
  public findDeclaration(
    file: string,
    name: string,
    seen = new Set<string>()
  ): Declaration | undefined {
    const key = `${file}#${name}`;

    if (seen.has(key)) {
      return undefined;
    }

    seen.add(key);

    const sourceFile = this.getSourceFile(file);
    const nodes = sourceFile.statements.filter(
      (statement) => declaresName(statement, name) && isExported(statement)
    );

    if (nodes.length > 0) {
      return { file, name, nodes, sourceFile };
    }

    const starTargets: string[] = [];

    for (const statement of sourceFile.statements) {
      if (!ts.isExportDeclaration(statement)) {
        continue;
      }

      const specifier =
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier)
          ? statement.moduleSpecifier.text
          : undefined;

      if (!statement.exportClause) {
        if (specifier) {
          starTargets.push(specifier);
        }

        continue;
      }

      if (!ts.isNamedExports(statement.exportClause)) {
        continue;
      }

      for (const element of statement.exportClause.elements) {
        if (element.name.text !== name) {
          continue;
        }

        const localName = (element.propertyName ?? element.name).text;

        if (specifier) {
          const target = this.resolveFile(specifier, file);

          return target
            ? this.findDeclaration(target, localName, seen)
            : undefined;
        }

        // export { local as name }, where local may itself be imported
        return this.findLocal(file, localName, seen);
      }
    }

    const found = starTargets
      .map((specifier) => this.resolveFile(specifier, file))
      .filter((target) => target !== undefined)
      .map((target) => this.findDeclaration(target, name, seen))
      .filter((declaration) => declaration !== undefined);

    if (found.length > 1) {
      throw new Error(
        `'${name}' is ambiguous in ${file}: export * provides it from ${found
          .map((declaration) => declaration.file)
          .join(' and ')}`
      );
    }

    return found[0];
  }

  private findLocal(file: string, name: string, seen: Set<string>) {
    const sourceFile = this.getSourceFile(file);

    for (const statement of sourceFile.statements) {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier)
      ) {
        continue;
      }

      const bindings = statement.importClause?.namedBindings;

      if (!bindings || !ts.isNamedImports(bindings)) {
        continue;
      }

      for (const element of bindings.elements) {
        if (element.name.text === name) {
          const target = this.resolveFile(statement.moduleSpecifier.text, file);

          return target
            ? this.findDeclaration(
                target,
                (element.propertyName ?? element.name).text,
                seen
              )
            : undefined;
        }
      }
    }

    const nodes = sourceFile.statements.filter((statement) =>
      declaresName(statement, name)
    );

    return nodes.length > 0 ? { file, name, nodes, sourceFile } : undefined;
  }

  private matchAlias(specifier: string) {
    for (const { pattern, targets } of this.aliases) {
      const match = pattern.exec(specifier);

      if (match) {
        return targets[0].replace('*', match[1] ?? '').replace(/^\.\//, '');
      }
    }

    return undefined;
  }

  private resolveFile(specifier: string, fromFile: string) {
    const resolved = this.resolveModule(specifier, fromFile);

    return resolved.kind === 'file' ? resolved.file : undefined;
  }
}

export function declaresName(statement: ts.Statement, name: string) {
  if (
    ts.isFunctionDeclaration(statement) ||
    ts.isClassDeclaration(statement) ||
    ts.isInterfaceDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement) ||
    ts.isEnumDeclaration(statement) ||
    ts.isModuleDeclaration(statement)
  ) {
    return statement.name?.getText() === name;
  }

  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.some(
      (declaration) =>
        ts.isIdentifier(declaration.name) && declaration.name.text === name
    );
  }

  return false;
}

function isExported(statement: ts.Statement) {
  return (
    ts.canHaveModifiers(statement) &&
    (ts.getModifiers(statement) ?? []).some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
    )
  );
}

export function getDecoratorNames(node: ts.Node) {
  if (!ts.canHaveDecorators(node)) {
    return [];
  }

  return (ts.getDecorators(node) ?? []).map((decorator) => {
    const expression = ts.isCallExpression(decorator.expression)
      ? decorator.expression.expression
      : decorator.expression;

    return expression.getText();
  });
}

// All members of a class with this name: overloads, or a getter and a setter
export function findClassMembers(node: ts.ClassDeclaration, name: string) {
  return node.members.filter((member) => {
    if (ts.isConstructorDeclaration(member)) {
      return name === 'constructor';
    }

    return member.name !== undefined && member.name.getText() === name;
  });
}
