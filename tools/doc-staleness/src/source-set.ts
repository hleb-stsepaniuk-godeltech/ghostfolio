import { posix } from 'node:path';
import ts from 'typescript';

import { isInside, type Manifest } from './manifest.ts';
import { parsePrismaBlocks, PRISMA_SCHEMA } from './prisma.ts';
import type { Repo } from './repo.ts';
import {
  findClassMembers,
  getDecoratorNames,
  type Declaration,
  TsResolver
} from './ts-resolver.ts';

// Presentational code outside the root is never part of the source set
const PRESENTATIONAL_DECORATORS = new Set([
  'Component',
  'Directive',
  'NgModule',
  'Pipe'
]);
const I18N_PATH = /(^|\/)i18n(\/|\.[^/]+$)/;

const SCRIPT_FILE = /\.[cm]?[jt]sx?$/;

export interface FileEntry {
  full: boolean;
  // decl:<name>, member:<class>.<member> or block:<name>, mapped to the
  // text that is hashed
  parts: Map<string, string>;
}

export type SourceSet = Map<string, FileEntry>;

// parts is set only in parts mode
export interface DescribedEntry {
  file: string;
  mode: 'full' | 'parts';
  parts?: string[];
}

type Bindings = 'all' | { imported: string; local: string }[];

// How an imported class is used in one file: through injected fields only,
// with the members called on them, or as anything else (whole)
type ClassUsage = { members: Set<string> } | 'whole';

export function computeSourceSet(repo: Repo, manifest: Manifest): SourceSet {
  const resolver = new TsResolver(repo);
  const entries: SourceSet = new Map();
  const queue = [manifest.entry];
  const visited = new Set<string>();

  const isExcluded = (file: string) =>
    manifest.exclude.some((path) => isInside(file, path));
  const isInRoot = (file: string) => isInside(file, manifest.root);

  const getEntry = (file: string) => {
    let entry = entries.get(file);

    if (!entry) {
      entry = { full: false, parts: new Map() };
      entries.set(file, entry);
    }

    return entry;
  };

  const addFull = (file: string, from: string) => {
    if (!repo.fileExists(file)) {
      throw new Error(`${file} not found (referenced from ${from})`);
    }

    getEntry(file).full = true;
  };

  const addDeclaration = ({ file, name, nodes }: Declaration) => {
    getEntry(file).parts.set(`decl:${name}`, textOf(nodes));
  };

  const addReference = (
    fromFile: string,
    specifier: string,
    bindings: Bindings,
    usage: Map<string, ClassUsage>
  ) => {
    const resolved = resolver.resolveModule(specifier, fromFile);

    if (resolved.kind === 'external') {
      return;
    }

    if (resolved.kind === 'unresolved') {
      throw new Error(`Cannot resolve '${specifier}' from ${fromFile}`);
    }

    if (resolved.kind === 'generated') {
      addPrismaBlocks(fromFile, specifier, bindings);

      return;
    }

    const target = resolved.file;

    if (isExcluded(target) || I18N_PATH.test(target)) {
      return;
    }

    if (isInRoot(target)) {
      queue.push(target);

      return;
    }

    if (bindings === 'all') {
      addFull(target, fromFile);

      return;
    }

    for (const { imported, local } of bindings) {
      const declaration = resolver.findDeclaration(target, imported);

      if (!declaration) {
        throw new Error(
          `'${imported}' is not declared in ${target} (imported from ${fromFile})`
        );
      }

      if (isExcluded(declaration.file) || I18N_PATH.test(declaration.file)) {
        continue;
      }

      if (isInRoot(declaration.file)) {
        queue.push(declaration.file);

        continue;
      }

      const [node] = declaration.nodes;

      if (!ts.isClassDeclaration(node)) {
        addDeclaration(declaration);

        continue;
      }

      if (
        getDecoratorNames(node).some((name) =>
          PRESENTATIONAL_DECORATORS.has(name)
        )
      ) {
        continue;
      }

      const classUsage = usage.get(local) ?? 'whole';

      if (classUsage === 'whole') {
        addDeclaration(declaration);

        continue;
      }

      for (const member of classUsage.members) {
        const members = findClassMembers(node, member);

        if (members.length === 0) {
          // Inherited or dynamic: the class is the smallest safe unit
          addDeclaration(declaration);
        } else {
          getEntry(declaration.file).parts.set(
            `member:${declaration.name}.${member}`,
            textOf(members)
          );
        }
      }
    }
  };

  const addPrismaBlocks = (
    fromFile: string,
    specifier: string,
    bindings: Bindings
  ) => {
    if (bindings === 'all') {
      throw new Error(
        `Import named blocks from '${specifier}' in ${fromFile}, the generated client is resolved from ${PRISMA_SCHEMA}`
      );
    }

    const schema = repo.readFile(PRISMA_SCHEMA);

    if (schema === undefined) {
      throw new Error(`${PRISMA_SCHEMA} not found`);
    }

    const blocks = parsePrismaBlocks(schema);

    for (const { imported } of bindings) {
      const block = blocks.get(imported);

      if (!block) {
        throw new Error(
          `'${imported}' is not a block in ${PRISMA_SCHEMA} (imported from ${fromFile})`
        );
      }

      getEntry(PRISMA_SCHEMA).parts.set(`block:${imported}`, block.text);
    }
  };

  for (const include of manifest.include) {
    if (!isExcluded(include)) {
      addFull(include, 'include');
    }
  }

  while (queue.length > 0) {
    const file = queue.shift()!;

    if (visited.has(file)) {
      continue;
    }

    visited.add(file);
    addFull(file, 'the import walk');

    if (!SCRIPT_FILE.test(file)) {
      continue;
    }

    const sourceFile = resolver.getSourceFile(file);
    const { inline, urls } = findTemplates(sourceFile);
    const templateText = [...inline];

    for (const url of urls) {
      const templateFile = posix.join(posix.dirname(file), url);

      addFull(templateFile, file);
      queue.push(templateFile);
      templateText.push(repo.readFile(templateFile) ?? '');
    }

    const usage = analyzeClassUsage(sourceFile, templateText.join('\n'));

    for (const { bindings, specifier } of findModuleReferences(sourceFile)) {
      addReference(file, specifier, bindings, usage);
    }
  }

  return mergeClassParts(entries);
}

export function describeSourceSet(sourceSet: SourceSet): DescribedEntry[] {
  return [...sourceSet.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([file, entry]) =>
      entry.full
        ? { file, mode: 'full' as const }
        : {
            file,
            mode: 'parts' as const,
            parts: [...entry.parts.keys()].sort()
          }
    );
}

// A class hashed whole makes its member hashes redundant
function mergeClassParts(entries: SourceSet) {
  for (const entry of entries.values()) {
    for (const key of [...entry.parts.keys()]) {
      const match = /^member:([^.]+)\./.exec(key);

      if (match && entry.parts.has(`decl:${match[1]}`)) {
        entry.parts.delete(key);
      }
    }
  }

  return entries;
}

function textOf(nodes: ts.Node[]) {
  return nodes.map((node) => node.getText()).join('\n');
}

function findModuleReferences(sourceFile: ts.SourceFile) {
  const references: { bindings: Bindings; specifier: string }[] = [];

  for (const statement of sourceFile.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      const clause = statement.importClause;
      const named = clause?.namedBindings;
      let bindings: Bindings = 'all';

      if (clause && !clause.name && named && ts.isNamedImports(named)) {
        bindings = named.elements.map((element) => ({
          imported: (element.propertyName ?? element.name).text,
          local: element.name.text
        }));
      }

      references.push({ bindings, specifier: statement.moduleSpecifier.text });
    }

    if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      const clause = statement.exportClause;
      const bindings: Bindings =
        clause && ts.isNamedExports(clause)
          ? clause.elements.map((element) => ({
              imported: (element.propertyName ?? element.name).text,
              local: element.name.text
            }))
          : 'all';

      references.push({ bindings, specifier: statement.moduleSpecifier.text });
    }
  }

  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      references.push({ bindings: 'all', specifier: node.arguments[0].text });
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  return references;
}

function findTemplates(sourceFile: ts.SourceFile) {
  const inline: string[] = [];
  const urls: string[] = [];

  for (const statement of sourceFile.statements) {
    if (!ts.isClassDeclaration(statement)) {
      continue;
    }

    for (const decorator of ts.getDecorators(statement) ?? []) {
      const call = decorator.expression;

      if (
        !ts.isCallExpression(call) ||
        call.expression.getText() !== 'Component' ||
        !call.arguments[0] ||
        !ts.isObjectLiteralExpression(call.arguments[0])
      ) {
        continue;
      }

      for (const property of call.arguments[0].properties) {
        if (
          !ts.isPropertyAssignment(property) ||
          !ts.isStringLiteralLike(property.initializer)
        ) {
          continue;
        }

        const name = property.name.getText();

        if (name === 'templateUrl') {
          urls.push(property.initializer.text);
        } else if (name === 'template') {
          inline.push(property.initializer.text);
        }
      }
    }
  }

  return { inline, urls };
}

// Narrows an imported class to the members the file calls on it. That holds
// only when every use of the class is an injection, inject(X) or a
// constructor parameter property, and every use of the injected field is
// this.<field>.<member> on a private field. Anything else hashes the class
// whole, including any use of this that is not this.<name>, since that can
// reach a field without spelling it.
function analyzeClassUsage(sourceFile: ts.SourceFile, templateText: string) {
  const importedNames = new Set<string>();

  for (const statement of sourceFile.statements) {
    const named = ts.isImportDeclaration(statement)
      ? statement.importClause?.namedBindings
      : undefined;

    if (named && ts.isNamedImports(named)) {
      for (const element of named.elements) {
        importedNames.add(element.name.text);
      }
    }
  }

  const fields = new Map<string, { inConstructor: boolean; name: string }[]>();
  const whole = new Set<string>();
  let thisEscapes = false;

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      return;
    }

    if (
      node.kind === ts.SyntaxKind.ThisKeyword &&
      !(
        ts.isPropertyAccessExpression(node.parent) &&
        node.parent.expression === node
      )
    ) {
      thisEscapes = true;
    }

    if (ts.isIdentifier(node) && importedNames.has(node.text)) {
      const field = getInjectedField(node);

      if (field) {
        fields.set(node.text, [...(fields.get(node.text) ?? []), field]);
      } else {
        whole.add(node.text);
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  const usage = new Map<string, ClassUsage>();

  for (const [className, classFields] of fields) {
    if (whole.has(className) || thisEscapes) {
      whole.add(className);

      continue;
    }

    const members = new Set<string>();
    let escapes = false;

    for (const field of classFields) {
      if (mentionsIdentifier(templateText, field.name)) {
        escapes = true;
      }

      const found = collectFieldMembers(sourceFile, field);

      if (found === 'escapes') {
        escapes = true;
      } else {
        found.forEach((member) => members.add(member));
      }
    }

    usage.set(className, escapes ? 'whole' : { members });
  }

  for (const className of whole) {
    usage.set(className, 'whole');
  }

  return usage;
}

// A protected or public field is reachable from subclasses and other files
function isPrivate(node: ts.Declaration) {
  return (ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Private) !== 0;
}

function mentionsIdentifier(text: string, name: string) {
  const escaped = name.replace(/[$]/g, '\\$&');

  return new RegExp(`(?<![\\w$])${escaped}(?![\\w$])`).test(text);
}

function getInjectedField(identifier: ts.Identifier) {
  const parent = identifier.parent;

  // private readonly field = inject(X)
  if (
    ts.isCallExpression(parent) &&
    parent.arguments[0] === identifier &&
    ts.isIdentifier(parent.expression) &&
    parent.expression.text === 'inject' &&
    ts.isPropertyDeclaration(parent.parent) &&
    parent.parent.initializer === parent &&
    ts.isIdentifier(parent.parent.name) &&
    isPrivate(parent.parent)
  ) {
    return { inConstructor: false, name: parent.parent.name.text };
  }

  // constructor(private field: X)
  if (
    ts.isTypeReferenceNode(parent) &&
    parent.typeName === identifier &&
    ts.isParameter(parent.parent) &&
    parent.parent.type === parent &&
    ts.isConstructorDeclaration(parent.parent.parent) &&
    ts.isIdentifier(parent.parent.name) &&
    ts.isParameterPropertyDeclaration(parent.parent, parent.parent.parent) &&
    isPrivate(parent.parent)
  ) {
    return { inConstructor: true, name: parent.parent.name.text };
  }

  return undefined;
}

function collectFieldMembers(
  sourceFile: ts.SourceFile,
  field: { inConstructor: boolean; name: string }
): Set<string> | 'escapes' {
  const members = new Set<string>();
  let escapes = false;

  const visit = (node: ts.Node) => {
    if (
      ts.isPropertyAccessExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ThisKeyword &&
      node.name.text === field.name
    ) {
      const parent = node.parent;

      if (ts.isPropertyAccessExpression(parent) && parent.expression === node) {
        members.add(parent.name.text);
      } else {
        escapes = true;
      }
    }

    // Inside the constructor the parameter is also reachable without this
    if (
      field.inConstructor &&
      ts.isIdentifier(node) &&
      node.text === field.name &&
      ts.findAncestor(node, ts.isConstructorDeclaration) &&
      !ts.isParameter(node.parent) &&
      !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)
    ) {
      escapes = true;
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  return escapes ? 'escapes' : members;
}
