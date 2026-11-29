import {
  ImplicitReceiver,
  parseTemplate,
  PropertyRead,
  RecursiveAstVisitor,
  SafeCall,
  ThisReceiver,
  TmplAstBoundEvent,
  TmplAstDeferredBlock,
  TmplAstElement,
  TmplAstForLoopBlock,
  TmplAstIfBlock,
  TmplAstSwitchBlock,
  TmplAstTemplate,
  type AST,
  type Call,
  type TmplAstNode
} from '@angular/compiler';
import ts from 'typescript';

import { parsePrismaBlocks } from './prisma.ts';
import type { Repo } from './repo.ts';
import { declaresName, findClassMembers, TsResolver } from './ts-resolver.ts';

// The code a citation may quote. One entry per match of the locator, each a
// list of pieces the fragment is searched in one by one, so a fragment never
// matches across two pieces.
export type SymbolSpans = string[][];

// One resolver per file type, on the same parsers the hasher uses
export class CitationResolver {
  private readonly repo: Repo;
  private tsResolver?: TsResolver;

  public constructor(repo: Repo) {
    this.repo = repo;
  }

  public resolve(file: string, locator: string): SymbolSpans {
    const extension = /\.[^./]+$/.exec(file)?.[0] ?? file;

    switch (extension) {
      case '.html':
        return resolveTemplate(this.read(file), file, locator);
      case '.prisma':
        return resolvePrismaEnum(this.read(file), file, locator);
      case '.ts':
        return resolveTs(this.getSourceFile(file), file, locator);
      default:
        throw new Error(`no resolver for ${extension} files (${file})`);
    }
  }

  private getSourceFile(file: string) {
    this.read(file);
    this.tsResolver ??= new TsResolver(this.repo);

    return this.tsResolver.getSourceFile(file);
  }

  private read(file: string) {
    const text = this.repo.readFile(file);

    if (text === undefined) {
      throw new Error(`${file} not found`);
    }

    return text;
  }
}

// <name>: a top-level declaration, else the member of the one class that has
// it. <Class>.<member>: a member of that class or interface.
function resolveTs(
  sourceFile: ts.SourceFile,
  file: string,
  locator: string
): SymbolSpans {
  const notFound = () => new Error(`'${locator}' not found in ${file}`);
  const [owner, member] = locator.split('.');
  const textOf = (nodes: readonly ts.Node[]) =>
    nodes.map((node) => node.getText()).join('\n');

  if (member !== undefined) {
    const members = sourceFile.statements.flatMap((statement): ts.Node[] => {
      if (!declaresName(statement, owner)) {
        return [];
      }

      if (ts.isClassDeclaration(statement)) {
        return findClassMembers(statement, member);
      }

      if (ts.isInterfaceDeclaration(statement)) {
        return statement.members.filter(
          (node) => node.name?.getText() === member
        );
      }

      return [];
    });

    if (members.length === 0) {
      throw notFound();
    }

    return [[textOf(members)]];
  }

  const declarations = sourceFile.statements.filter((statement) =>
    declaresName(statement, locator)
  );

  if (declarations.length > 0) {
    return [[textOf(declarations)]];
  }

  const byClass = sourceFile.statements
    .filter(ts.isClassDeclaration)
    .map((node) => ({
      members: findClassMembers(node, locator),
      name: node.name?.text ?? '(anonymous)'
    }))
    .filter(({ members }) => members.length > 0);

  if (byClass.length > 1) {
    const names = byClass.map(({ name }) => name);

    throw new Error(
      `'${locator}' is in ${names.join(' and ')}, cite ${names
        .map((name) => `${name}.${locator}`)
        .join(' or ')}`
    );
  }

  if (byClass.length === 0) {
    throw notFound();
  }

  return [[textOf(byClass[0].members)]];
}

function resolvePrismaEnum(
  schema: string,
  file: string,
  locator: string
): SymbolSpans {
  const block = parsePrismaBlocks(schema).get(locator);

  if (block?.kind !== 'enum') {
    throw new Error(`'${locator}' is not an enum in ${file}`);
  }

  return [[block.text]];
}

class CallFinder extends RecursiveAstVisitor {
  public found = false;
  private readonly name: string;

  public constructor(name: string) {
    super();
    this.name = name;
  }

  public override visitCall(ast: Call, context: unknown) {
    this.check(ast);

    return super.visitCall(ast, context);
  }

  public override visitSafeCall(ast: SafeCall, context: unknown) {
    this.check(ast);

    return super.visitSafeCall(ast, context);
  }

  // name(), this.name() or name?.() on the component
  private check({ receiver }: Call | SafeCall) {
    if (
      receiver instanceof PropertyRead &&
      (receiver.receiver instanceof ImplicitReceiver ||
        receiver.receiver instanceof ThisReceiver) &&
      receiver.name === this.name
    ) {
      this.found = true;
    }
  }
}

function callsMethod(handler: AST, name: string) {
  const finder = new CallFinder(name);

  handler.visit(finder);

  return finder.found;
}

// <name>: an element with formControlName="<name>", or one whose event
// binding calls <name>(). Its span is the element, the start tags of its
// ancestor elements and the headers of the control-flow blocks around it,
// innermost first. Visibility sits on ancestor wrappers as [class.d-none],
// so the element alone would miss it.
function resolveTemplate(
  template: string,
  file: string,
  name: string
): SymbolSpans {
  const { errors, nodes } = parseTemplate(template, file, {
    preserveWhitespaces: true
  });

  if (errors?.length) {
    throw new Error(
      `${file} does not parse: ${errors.map((error) => error.msg).join('; ')}`
    );
  }

  const matches: SymbolSpans = [];

  const isMatch = (node: TmplAstElement | TmplAstTemplate) =>
    node.attributes.some(
      (attribute) =>
        attribute.name === 'formControlName' && attribute.value === name
    ) ||
    node.outputs.some((output: TmplAstBoundEvent) =>
      callsMethod(output.handler, name)
    );

  const visit = (nodes: TmplAstNode[], around: string[]) => {
    for (const node of nodes) {
      if (node instanceof TmplAstElement || node instanceof TmplAstTemplate) {
        if (isMatch(node)) {
          matches.push([node.sourceSpan.toString(), ...around]);
        }

        visit(node.children, [node.startSourceSpan.toString(), ...around]);
      } else if (node instanceof TmplAstIfBlock) {
        // An @else only makes sense with the conditions before it
        const headers: string[] = [];

        for (const branch of node.branches) {
          headers.unshift(branch.startSourceSpan.toString());
          visit(branch.children, [...headers, ...around]);
        }
      } else if (node instanceof TmplAstSwitchBlock) {
        const header = node.startSourceSpan.toString();

        for (const group of node.groups) {
          visit(group.children, [
            ...group.cases.map((item) => item.startSourceSpan.toString()),
            header,
            ...around
          ]);
        }
      } else if (node instanceof TmplAstForLoopBlock) {
        const header = node.startSourceSpan.toString();

        visit(node.children, [header, ...around]);

        if (node.empty) {
          visit(node.empty.children, [
            node.empty.startSourceSpan.toString(),
            header,
            ...around
          ]);
        }
      } else if (node instanceof TmplAstDeferredBlock) {
        const header = node.startSourceSpan.toString();

        visit(node.children, [header, ...around]);

        for (const sub of [node.placeholder, node.loading, node.error]) {
          if (sub) {
            visit(sub.children, [
              sub.startSourceSpan.toString(),
              header,
              ...around
            ]);
          }
        }
      } else if ('children' in node && Array.isArray(node.children)) {
        // Blocks this resolver does not know yet still keep their header
        const span = (node as { startSourceSpan?: { toString(): string } })
          .startSourceSpan;

        visit(node.children, span ? [span.toString(), ...around] : around);
      }
    }
  };

  visit(nodes, []);

  if (matches.length === 0) {
    throw new Error(
      `no formControlName '${name}' and no event binding that calls ${name}() in ${file}`
    );
  }

  return matches;
}
