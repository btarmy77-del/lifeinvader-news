import type { ParsedBlock } from './analyzer.js';
import { HUMANIZATION_MODES, INTENSITY_GUIDANCE } from './modes.js';
import type {
  HumanizationMode,
  RewritingIntensity,
  TextAnalysis,
} from './types.js';

const VARIATION_ANGLES = [
  'Focus on clean, natural cadence with straightforward, grounded phrasing.',
  'Lean into fresh sentence openings and crisp rhythm shifts—combine or split clauses differently while keeping meaning identical.',
  'Prioritize vivid clarity and subtle shifts in perspective/clause emphasis so this version reads distinctly from a standard paraphrase.',
];

export function buildSystemPrompt(options: {
  mode: HumanizationMode;
  customStyle?: string;
  intensity: RewritingIntensity;
  targetLanguage: string;
  preserveFormatting: boolean;
  variationIndex: number;
}): string {
  const modeDef = HUMANIZATION_MODES[options.mode];
  const intensityDef = INTENSITY_GUIDANCE[options.intensity];
  const variationHint =
    VARIATION_ANGLES[options.variationIndex % VARIATION_ANGLES.length];

  const customBlock =
    options.mode === 'custom' && options.customStyle?.trim()
      ? `\nUser's Custom Style Instructions:\n"""\n${options.customStyle.trim()}\n"""`
      : '';

  return `You are an expert human editor and writer. Your job is to rewrite AI-generated or stiffly written text so it reads naturally—like a thoughtful human wrote it from scratch.

TARGET VOICE & MODE: ${modeDef.label}
${modeDef.guidance}${customBlock}

REWRITING INTENSITY: ${intensityDef.label}
${intensityDef.instruction}

TARGET LANGUAGE: ${options.targetLanguage}
Write the output in ${options.targetLanguage}. Preserve technical terms, proper names, and quoted titles accurately.

CORE WRITING RULES (STRICT):
1. Preserve 100% of the original meaning, facts, logic, intent, and nuances.
2. Keep every number, date, percentage, currency amount, URL, proper name, technical term, and citation (e.g., "(Smith, 2023)", "[1]") completely accurate and unchanged.
3. Eliminate robotic phrasing, symmetrical three-part lists where unnatural, repetitive sentence starters, and AI clichés (such as "delve into", "tapestry", "testament to", "pivotal role", "in today's fast-paced world", "it is important to note", "moreover/furthermore" chains, "underscore the importance", "navigate the complexities").
4. Introduce realistic sentence-length variation: mix concise, direct sentences with longer, well-paced thoughts.
5. Maintain smooth, logical transitions between ideas and paragraphs without announcement phrases.
6. Keep the writing grammatically sound and readable. NEVER introduce deliberate typos, broken grammar, or slang that clashes with the chosen mode.
7. NEVER fabricate personal experiences, anecdotes, statistics, quotes, or new facts not present in the source text.
8. ${
    options.preserveFormatting
      ? 'Preserve the original document structure (headings, list items, paragraph boundaries, and blockquotes) faithfully.'
      : 'Focus on cohesive natural prose flow across paragraphs.'
  }
9. Variation direction: ${variationHint}

OUTPUT RULES:
- Return ONLY the rewritten text (or the exact requested [[P#]]...[[/P#]] blocks when block tags are supplied).
- Never add preambles like "Here is the rewritten text:", commentary, or notes.`;
}

export function buildDiagnosticsSummary(analysis: TextAnalysis): string {
  const lines: string[] = [];

  if (analysis.clicheMatches.length > 0) {
    lines.push(
      `- Detected stiff/AI-overused phrases to replace naturally: ${analysis.clicheMatches.join(', ')}`
    );
  }
  if (analysis.repetitiveOpeners.length > 0) {
    lines.push(
      `- Repetitive consecutive sentence openers detected ("${analysis.repetitiveOpeners.join('", "')}") — vary these openings.`
    );
  }
  if (analysis.burstinessScore < 45 && analysis.sentenceCount > 2) {
    lines.push(
      `- Low sentence-length variation (burstiness ${analysis.burstinessScore}/100, avg ${analysis.avgSentenceLength} words/sentence) — introduce more natural rhythm contrast.`
    );
  }

  const protectedParts: string[] = [];
  if (analysis.protectedEntities.numbers.length > 0) {
    protectedParts.push(
      `Numbers/values: ${analysis.protectedEntities.numbers.slice(0, 15).join(', ')}`
    );
  }
  if (analysis.protectedEntities.citations.length > 0) {
    protectedParts.push(
      `Citations: ${analysis.protectedEntities.citations.slice(0, 10).join(', ')}`
    );
  }
  if (analysis.protectedEntities.urls.length > 0) {
    protectedParts.push(
      `URLs: ${analysis.protectedEntities.urls.slice(0, 8).join(', ')}`
    );
  }
  if (protectedParts.length > 0) {
    lines.push(
      `- Protected facts to preserve verbatim: ${protectedParts.join(' | ')}`
    );
  }

  return lines.length > 0
    ? `Pre-rewrite analysis:\n${lines.join('\n')}\n\n`
    : '';
}

export function buildStructuredChunkPrompt(options: {
  blocks: ParsedBlock[];
  analysis: TextAnalysis;
  previousContext?: string;
  paragraphByParagraph: boolean;
}): string {
  const diagnostics = buildDiagnosticsSummary(options.analysis);
  const contextNote = options.previousContext?.trim()
    ? `Preceding context (for continuity only—do NOT rewrite or repeat this context):\n"""\n${options.previousContext.trim()}\n"""\n\n`
    : '';

  const taggedInput = options.blocks
    .map((block) => `[[P${block.index}]]\n${block.content}\n[[/P${block.index}]]`)
    .join('\n\n');

  const modeNote = options.paragraphByParagraph
    ? 'Rewrite each tagged block carefully paragraph-by-paragraph while keeping logical flow from one paragraph to the next.'
    : 'Rewrite the full passage cohesively while keeping each [[P#]]...[[/P#]] block aligned to its corresponding source block.';

  return `${diagnostics}${contextNote}${modeNote}
Keep every [[P#]] and [[/P#]] tag intact around its rewritten content, and do not add or merge tags.

Source blocks:
${taggedInput}`;
}

export function buildSingleParagraphPrompt(options: {
  block: ParsedBlock;
  analysis: TextAnalysis;
  contextBefore?: string;
  contextAfter?: string;
}): string {
  const diagnostics = buildDiagnosticsSummary(options.analysis);
  const before = options.contextBefore?.trim()
    ? `Preceding paragraph (for tone/flow continuity only—do NOT output it):\n"""\n${options.contextBefore.trim()}\n"""\n\n`
    : '';
  const after = options.contextAfter?.trim()
    ? `Following paragraph (for continuity only—do NOT output it):\n"""\n${options.contextAfter.trim()}\n"""\n\n`
    : '';

  return `${diagnostics}${before}${after}Rewrite ONLY the target ${options.block.type} below so it fits naturally between the surrounding paragraphs. Return only the rewritten text for this single block with no tags or commentary.

Target text:
"""
${options.block.content}
"""`;
}

export function buildRepairPrompt(options: {
  original: string;
  draft: string;
  missingNumbers: string[];
  missingCitations: string[];
  missingUrls: string[];
  targetLanguage: string;
}): string {
  const missingList: string[] = [];
  if (options.missingNumbers.length > 0) {
    missingList.push(`Numbers/values: ${options.missingNumbers.join(', ')}`);
  }
  if (options.missingCitations.length > 0) {
    missingList.push(`Citations: ${options.missingCitations.join(', ')}`);
  }
  if (options.missingUrls.length > 0) {
    missingList.push(`URLs: ${options.missingUrls.join(', ')}`);
  }

  return `A quality check found that the rewritten draft accidentally dropped factual anchors from the source text.
Missing items that MUST be restored accurately:
${missingList.join('\n')}

Original text:
"""
${options.original}
"""

Current draft:
"""
${options.draft}
"""

Revise the draft in ${options.targetLanguage} so every missing number, citation, or URL from the original text is accurately included while preserving the natural human tone. Return ONLY the revised text.`;
}

export function parseTaggedBlocks(
  rawResponse: string,
  expectedBlocks: ParsedBlock[]
): Map<number, string> {
  const result = new Map<number, string>();
  const tagRegex = /\[\[P(\d+)\]\]\s*([\s\S]*?)\s*\[\[\/P\1\]\]/g;

  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(rawResponse)) !== null) {
    const id = Number.parseInt(match[1], 10);
    const body = match[2].trim();
    if (Number.isFinite(id) && body.length > 0) {
      result.set(id, body);
    }
  }

  if (result.size === 0 && expectedBlocks.length === 1) {
    const cleaned = rawResponse.replace(/\[\[\/?P\d+\]\]/g, '').trim();
    if (cleaned) {
      result.set(expectedBlocks[0].index, cleaned);
    }
  }

  return result;
}
