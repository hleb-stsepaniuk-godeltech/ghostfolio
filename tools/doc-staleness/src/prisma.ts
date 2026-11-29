export const PRISMA_SCHEMA = 'prisma/schema.prisma';

export interface PrismaBlock {
  kind: string;
  name: string;
  text: string;
}

const BLOCK_START = /^(enum|model|type|view)\s+(\w+)\s*\{/gm;

// The generated client (@ghostfolio/prisma/*) is not committed, so enums and
// model types are read from the schema they are generated from
export function parsePrismaBlocks(schema: string) {
  const blocks = new Map<string, PrismaBlock>();

  for (const match of schema.matchAll(BLOCK_START)) {
    const start = match.index;
    const end = schema.indexOf('\n}', start);
    const text = schema.slice(start, end === -1 ? undefined : end + 2);

    blocks.set(match[2], { kind: match[1], name: match[2], text });
  }

  return blocks;
}
