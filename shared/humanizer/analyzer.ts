import { detectLanguage } from './language.js';
import type {
  ParagraphSegment,
  ProtectedEntities,
  TextAnalysis,
} from './types.js';

const AI_CLICHE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'delve into', regex: /\bdelve(?:s|d|ing)?\s+into\b/i },
  {
    label: "in today's fast-paced world",
    regex: /\bin today['’]s fast[- ]paced world\b/i,
  },
  {
    label: "in today's digital age",
    regex: /\bin today['’]s digital (?:age|era|landscape)\b/i,
  },
  {
    label: 'it is important to note',
    regex: /\bit is (?:important|worth|crucial|essential) to note\b/i,
  },
  { label: 'tapestry', regex: /\b(?:rich |vibrant )?tapestry\b/i },
  {
    label: 'underscore the importance',
    regex: /\bunderscore(?:s|d)? the importance\b/i,
  },
  { label: 'testament to', regex: /\btestament to\b/i },
  { label: 'pivotal role', regex: /\bpivotal role\b/i },
  { label: 'ever-evolving landscape', regex: /\bever[- ]evolving landscape\b/i },
  {
    label: 'navigate the complexities',
    regex: /\bnavigat(?:e|ing) the complexities\b/i,
  },
  { label: 'game-changer', regex: /\bgame[- ]changer\b/i },
  { label: 'comprehensive overview', regex: /\bcomprehensive overview\b/i },
  { label: 'foster a sense of', regex: /\bfoster(?:s|ing)? a sense of\b/i },
  {
    label: 'unlock the full potential',
    regex: /\bunlock(?:ing)? the (?:full )?potential\b/i,
  },
  { label: 'in conclusion', regex: /^\s*in conclusion[,:]/im },
  {
    label: 'moreover / furthermore overuse',
    regex: /\b(?:moreover|furthermore|additionally)\b,/i,
  },
  { label: 'embark on a journey', regex: /\bembark(?:ing)? on a journey\b/i },
  {
    label: 'seamless integration',
    regex: /\bseamless(?:ly)? integrat(?:e|ion|ing)\b/i,
  },
  { label: 'cutting-edge', regex: /\bcutting[- ]edge\b/i },
  { label: 'realm of', regex: /\bin the realm of\b/i },
];

export interface ParsedBlock {
  index: number;
  raw: string;
  content: string;
  type: ParagraphSegment['type'];
  prefix: string;
}

export function parseFormattingBlocks(text: string): ParsedBlock[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const blocks: ParsedBlock[] = [];
  const lines = normalized.split('\n');
  let i = 0;
  let blockIndex = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') {
      i++;
      continue;
    }

    if (line.trim().startsWith('```')) {
      const codeLines = [line];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        codeLines.push(lines[i]);
        i++;
      }
      const raw = codeLines.join('\n');
      blocks.push({
        index: blockIndex++,
        raw,
        content: raw,
        type: 'code',
        prefix: '',
      });
      continue;
    }

    const headingMatch = line.match(/^(#{1,6}\s+)(.+)$/);
    if (headingMatch) {
      blocks.push({
        index: blockIndex++,
        raw: line,
        content: headingMatch[2].trim(),
        type: 'heading',
        prefix: headingMatch[1],
      });
      i++;
      continue;
    }

    const listMatch = line.match(/^(\s*(?:[-*+]|\d+\.)\s+)(.+)$/);
    if (listMatch) {
      blocks.push({
        index: blockIndex++,
        raw: line,
        content: listMatch[2].trim(),
        type: 'list-item',
        prefix: listMatch[1],
      });
      i++;
      continue;
    }

    const quoteMatch = line.match(/^(>\s*)(.+)$/);
    if (quoteMatch) {
      const quoteLines = [quoteMatch[2].trim()];
      i++;
      while (i < lines.length) {
        const nextQuote = lines[i].match(/^(>\s*)(.+)$/);
        if (!nextQuote) break;
        quoteLines.push(nextQuote[2].trim());
        i++;
      }
      const content = quoteLines.join(' ');
      blocks.push({
        index: blockIndex++,
        raw: `> ${content}`,
        content,
        type: 'blockquote',
        prefix: '> ',
      });
      continue;
    }

    const paraLines = [line.trim()];
    i++;
    while (i < lines.length) {
      const next = lines[i];
      if (
        next.trim() === '' ||
        next.trim().startsWith('```') ||
        /^(#{1,6}\s+)/.test(next) ||
        /^(\s*(?:[-*+]|\d+\.)\s+)/.test(next) ||
        /^(>\s*)/.test(next)
      ) {
        break;
      }
      paraLines.push(next.trim());
      i++;
    }

    const content = paraLines.join(' ');
    blocks.push({
      index: blockIndex++,
      raw: content,
      content,
      type: 'paragraph',
      prefix: '',
    });
  }

  return blocks;
}

export function reconstructFormattedText(
  blocks: Array<{
    type: ParagraphSegment['type'];
    prefix: string;
    content: string;
  }>
): string {
  const output: string[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const current = blocks[i];
    const line =
      current.type === 'code'
        ? current.content
        : `${current.prefix}${current.content.trim()}`;

    if (i > 0) {
      const prev = blocks[i - 1];
      if (prev.type === 'list-item' && current.type === 'list-item') {
        output.push(line);
      } else {
        output.push(`\n${line}`);
      }
    } else {
      output.push(line);
    }
  }

  return output.join('\n').trim();
}

export function splitSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const raw = cleaned
    .split(/(?<=[.!?。！？])\s+(?=[A-Z0-9"'(\[\u00C0-\u024F\p{L}])/u)
    .map((s) => s.trim())
    .filter(Boolean);

  return raw.length > 0 ? raw : [cleaned];
}

export function extractProtectedEntities(text: string): ProtectedEntities {
  const urls = Array.from(
    new Set(text.match(/https?:\/\/[^\s)>\]]+/gi) ?? [])
  );

  const withoutUrls = text.replace(/https?:\/\/[^\s)>\]]+/gi, ' ');

  const citationMatches =
    withoutUrls.match(
      /(?:\([A-Z][A-Za-z-]+(?:\s+(?:&|and)\s+[A-Z][A-Za-z-]+)?(?:\s+et\s+al\.)?,?\s*(?:19|20)\d{2}[a-z]?(?:,\s*p+\.\s*\d+)?\)|\[\d+(?:\s*[-,]\s*\d+)*\])/g
    ) ?? [];
  const citations = Array.from(new Set(citationMatches.map((c) => c.trim())));

  const numberMatches =
    withoutUrls.match(
      /(?:[$€£¥]\s?)?\b\d+(?:[.,]\d+)*(?:%|\s?(?:million|billion|thousand|k|M|B)\b)?/g
    ) ?? [];
  const numbers = Array.from(new Set(numberMatches.map((n) => n.trim())));

  const properMatches =
    withoutUrls.match(
      /\b(?:[A-Z]{2,}(?:\s+[A-Z]{2,})*|[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)\b/g
    ) ?? [];
  const properTerms = Array.from(
    new Set(properMatches.map((p) => p.trim()))
  ).slice(0, 25);

  return {
    numbers,
    urls,
    citations,
    properTerms,
  };
}

function estimateSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 1;
  if (clean.length <= 3) return 1;
  const groups = clean
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '')
    .match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function analyzeText(text: string): TextAnalysis {
  const trimmed = text.trim();
  const charCount = text.length;
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;

  const blocks = parseFormattingBlocks(trimmed);
  const paragraphCount = blocks.filter((b) => b.type !== 'code').length;

  const sentences = splitSentences(
    blocks
      .filter((b) => b.type !== 'code')
      .map((b) => b.content)
      .join(' ')
  );
  const sentenceCount = sentences.length;

  const sentenceLengths = sentences.map(
    (s) => s.split(/\s+/).filter(Boolean).length
  );

  const avgSentenceLength =
    sentenceCount > 0
      ? Number(
          (
            sentenceLengths.reduce((acc, n) => acc + n, 0) / sentenceCount
          ).toFixed(1)
        )
      : 0;

  let sentenceLengthStdDev = 0;
  if (sentenceLengths.length > 1) {
    const variance =
      sentenceLengths.reduce(
        (acc, len) => acc + Math.pow(len - avgSentenceLength, 2),
        0
      ) / sentenceLengths.length;
    sentenceLengthStdDev = Number(Math.sqrt(variance).toFixed(1));
  }

  const burstinessScore =
    sentenceCount <= 1
      ? 50
      : Math.min(100, Math.round((sentenceLengthStdDev / 10) * 100));

  let readabilityScore = 65;
  if (wordCount > 0 && sentenceCount > 0) {
    const totalSyllables = words.reduce(
      (sum, w) => sum + estimateSyllables(w),
      0
    );
    const rawFlesch =
      206.835 -
      1.015 * (wordCount / sentenceCount) -
      84.6 * (totalSyllables / wordCount);
    readabilityScore = Math.max(0, Math.min(100, Math.round(rawFlesch)));
  }

  const clicheMatches = AI_CLICHE_PATTERNS.filter((p) =>
    p.regex.test(trimmed)
  ).map((p) => p.label);

  const repetitiveOpeners: string[] = [];
  for (let i = 1; i < sentences.length; i++) {
    const prevFirst = sentences[i - 1]
      .toLowerCase()
      .match(/^[\p{L}]+/u)?.[0];
    const currFirst = sentences[i].toLowerCase().match(/^[\p{L}]+/u)?.[0];
    if (prevFirst && currFirst && prevFirst === currFirst) {
      repetitiveOpeners.push(currFirst);
    }
  }

  return {
    wordCount,
    charCount,
    sentenceCount,
    paragraphCount,
    avgSentenceLength,
    sentenceLengthStdDev,
    burstinessScore,
    readabilityScore,
    detectedLanguage: detectLanguage(trimmed),
    clicheMatches,
    repetitiveOpeners: Array.from(new Set(repetitiveOpeners)),
    protectedEntities: extractProtectedEntities(trimmed),
  };
}
