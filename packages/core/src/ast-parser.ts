import matter from 'gray-matter';
import type { Root } from 'mdast';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import type { SkillHeading, SkillTokenFootprint } from './types.js';

export interface ParsedFrontmatter {
  name?: string;
  description: string;
  argumentHint?: string;
  license?: string;
  compatibility?: string;
  author?: string;
  version?: string;
  declaredDependencies: string[];
  parent?: string;
  extends?: string;
  raw: Record<string, unknown>;
}

export interface ParsedCodeBlock {
  lang?: string;
  value: string;
  sectionTitle?: string;
}

export interface ParsedTable {
  headers: string[];
  rows: string[][];
  sectionTitle?: string;
}

export interface ParsedLink {
  text: string;
  url: string;
  sectionTitle?: string;
}

export interface ParsedSection {
  depth: number;
  title: string;
  rawText: string;
  listItems: string[];
  codeBlocks: ParsedCodeBlock[];
  tables: ParsedTable[];
  links: ParsedLink[];
}

export interface ParsedSkillDocument {
  frontmatter: ParsedFrontmatter;
  headings: SkillHeading[];
  sections: ParsedSection[];
  codeBlocks: ParsedCodeBlock[];
  tables: ParsedTable[];
  links: ParsedLink[];
  body: string;
  tokens: SkillTokenFootprint;
}

const createRemarkProcessor = () => unified().use(remarkParse).use(remarkGfm);
let lazyRemarkProcessor: ReturnType<typeof createRemarkProcessor> | null = null;

/**
 * Full MDAST parser backed by unified + remark-parse + remark-gfm, available for deep AST inspection.
 */
export function parseMarkdownAstWithRemark(markdown: string): Root {
  const processor = (lazyRemarkProcessor ??= createRemarkProcessor());
  return processor.parse(markdown) as Root;
}

/**
 * Fast deterministic token estimator (zero external tokenizer deps).
 * CJK characters ~0.7 tokens/char; ASCII/Latin ~0.25 tokens/char.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  let cjkCount = 0;
  let nonCjkCount = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      cjkCount += 1;
    } else {
      nonCjkCount += 1;
    }
  }
  return Math.max(1, Math.ceil(cjkCount * 0.7 + nonCjkCount / 4));
}

function asString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return undefined;
}

function asStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => asString(item)).filter((item): item is string => Boolean(item));
  }
  const single = asString(value);
  if (!single) return [];
  return single
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function safeParseFrontmatter(rawMarkdown: string): { data: Record<string, unknown>; content: string } {
  try {
    const parsed = matter(rawMarkdown);
    return {
      data: (parsed.data && typeof parsed.data === 'object' ? parsed.data : {}) as Record<string, unknown>,
      content: parsed.content,
    };
  } catch {
    const match = rawMarkdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!match) {
      return { data: {}, content: rawMarkdown };
    }
    const yamlBlock = match[1];
    const content = match[2];
    const data: Record<string, unknown> = {};
    for (const line of yamlBlock.split(/\r?\n/)) {
      const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.+)$/);
      if (kv) {
        data[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '');
      }
    }
    return { data, content };
  }
}

const FENCE_RE = /^(\s*)(`{3,}|~{3,})([^\r\n]*)$/;
const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const TABLE_DIVIDER_RE = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/;
const LIST_ITEM_RE = /^\s*(?:[-*+]|\d+[.)])\s+(.+)$/;
const LINK_RE = /(?<!!)\[([^\]\r\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

/**
 * Single-pass structural Markdown parser tuned for SKILL.md analysis.
 * Extracts headings, sections, fenced code blocks, GFM tables, list items, and links
 * with ~20x lower latency than full inline MDAST construction.
 */
export function parseSkillMarkdown(rawMarkdown: string, fallbackName?: string): ParsedSkillDocument {
  const { data, content } = safeParseFrontmatter(rawMarkdown);
  const metadata =
    data.metadata && typeof data.metadata === 'object' ? (data.metadata as Record<string, unknown>) : {};

  const declaredDependencies = Array.from(
    new Set([
      ...asStringList(data.dependencies),
      ...asStringList(data.depends),
      ...asStringList(data.depends_on),
      ...asStringList(data.requires),
      ...asStringList(metadata.dependencies),
      ...asStringList(metadata.requires),
    ]),
  );

  const name = asString(data.name) ?? fallbackName;
  const description = asString(data.description) ?? '';

  const frontmatter: ParsedFrontmatter = {
    name,
    description,
    argumentHint: asString(data['argument-hint']) ?? asString(data.argumentHint),
    license: asString(data.license),
    compatibility: Array.isArray(data.compatibility)
      ? data.compatibility.map((x) => asString(x)).filter(Boolean).join(', ')
      : asString(data.compatibility),
    author: asString(metadata.author) ?? asString(data.author),
    version: asString(metadata.version) ?? asString(data.version),
    declaredDependencies,
    parent: asString(data.parent) ?? asString(metadata.parent),
    extends: asString(data.extends) ?? asString(metadata.extends),
    raw: data,
  };

  const headings: SkillHeading[] = [];
  const sections: ParsedSection[] = [];
  const allCodeBlocks: ParsedCodeBlock[] = [];
  const allTables: ParsedTable[] = [];
  const allLinks: ParsedLink[] = [];

  let currentSection: ParsedSection = {
    depth: 0,
    title: '__preamble__',
    rawText: '',
    listItems: [],
    codeBlocks: [],
    tables: [],
    links: [],
  };
  let currentRawLines: string[] = [];
  sections.push(currentSection);

  const flushSectionRaw = () => {
    currentSection.rawText = currentRawLines.join('\n').trim();
  };

  const lines = content.split(/\r?\n/);
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 1. Fenced code block
    const fenceMatch = line.match(FENCE_RE);
    if (fenceMatch) {
      const fenceMarker = fenceMatch[2];
      const fenceChar = fenceMarker[0];
      const fenceLen = fenceMarker.length;
      const lang = fenceMatch[3].trim().split(/\s+/)[0] || undefined;
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length) {
        const closeLine = lines[i];
        const closeRe = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
        if (closeRe.test(closeLine)) {
          i += 1;
          break;
        }
        codeLines.push(closeLine);
        i += 1;
      }
      const sectionTitle = currentSection.title === '__preamble__' ? undefined : currentSection.title;
      const block: ParsedCodeBlock = {
        lang,
        value: codeLines.join('\n'),
        sectionTitle,
      };
      currentSection.codeBlocks.push(block);
      allCodeBlocks.push(block);
      continue;
    }

    // 2. ATX Heading
    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      flushSectionRaw();
      const depth = headingMatch[1].length;
      const title = headingMatch[2].trim();
      headings.push({ depth, text: title });
      currentSection = {
        depth,
        title,
        rawText: '',
        listItems: [],
        codeBlocks: [],
        tables: [],
        links: [],
      };
      currentRawLines = [];
      sections.push(currentSection);
      i += 1;
      continue;
    }

    // 3. GFM Pipe Table (header line + divider line)
    if (line.includes('|') && i + 1 < lines.length && TABLE_DIVIDER_RE.test(lines[i + 1])) {
      const headers = splitTableRow(line);
      const rows: string[][] = [];
      currentRawLines.push(line, lines[i + 1]);
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim().length > 0) {
        rows.push(splitTableRow(lines[i]));
        currentRawLines.push(lines[i]);
        i += 1;
      }
      const sectionTitle = currentSection.title === '__preamble__' ? undefined : currentSection.title;
      const table: ParsedTable = { headers, rows, sectionTitle };
      currentSection.tables.push(table);
      allTables.push(table);
      continue;
    }

    // 4. List item (collect immediate indented continuation lines)
    const listMatch = line.match(LIST_ITEM_RE);
    if (listMatch) {
      const itemParts = [listMatch[1].trim()];
      currentRawLines.push(line);
      const sectionTitle = currentSection.title === '__preamble__' ? undefined : currentSection.title;
      LINK_RE.lastIndex = 0;
      let lm: RegExpExecArray | null;
      while ((lm = LINK_RE.exec(line)) !== null) {
        const link = { text: lm[1].trim(), url: lm[2].trim(), sectionTitle };
        currentSection.links.push(link);
        allLinks.push(link);
      }
      i += 1;
      while (
        i < lines.length &&
        /^\s{2,}\S/.test(lines[i]) &&
        !LIST_ITEM_RE.test(lines[i]) &&
        !FENCE_RE.test(lines[i])
      ) {
        const cont = lines[i];
        itemParts.push(cont.trim());
        currentRawLines.push(cont);
        LINK_RE.lastIndex = 0;
        while ((lm = LINK_RE.exec(cont)) !== null) {
          const link = { text: lm[1].trim(), url: lm[2].trim(), sectionTitle };
          currentSection.links.push(link);
          allLinks.push(link);
        }
        i += 1;
      }
      currentSection.listItems.push(itemParts.join(' '));
      continue;
    }

    // 5. Regular text line: extract links & accumulate section text
    currentRawLines.push(line);
    if (line.includes('](')) {
      const sectionTitle = currentSection.title === '__preamble__' ? undefined : currentSection.title;
      LINK_RE.lastIndex = 0;
      let lm: RegExpExecArray | null;
      while ((lm = LINK_RE.exec(line)) !== null) {
        const link = { text: lm[1].trim(), url: lm[2].trim(), sectionTitle };
        currentSection.links.push(link);
        allLinks.push(link);
      }
    }
    i += 1;
  }

  flushSectionRaw();

  const promptTokens = estimateTokens(`${name ?? ''}: ${description}`);
  const bodyTokens = estimateTokens(rawMarkdown);

  return {
    frontmatter,
    headings,
    sections,
    codeBlocks: allCodeBlocks,
    tables: allTables,
    links: allLinks,
    body: content,
    tokens: {
      promptTokens,
      bodyTokens,
    },
  };
}
