import type { ParsedBlock } from './analyzer.js';
import { HUMANIZATION_MODES, INTENSITY_GUIDANCE } from './modes.js';
import type {
  HumanizationMode,
  RewritingIntensity,
  TextAnalysis,
} from './types.js';

const VARIATION_ANGLES = [
  'Prioritize direct, grounded phrasing and crisp rhythm shifts without any filler.',
  'Reorganize clause order aggressively—lead with concrete action or facts, vary openers, and mix short declarative lines with longer sentences.',
  'Take a fresh editorial angle on sentence flow and transitions so cadence feels unmistakably human and distinct from standard paraphrasing.',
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

  const newsDiscipline =
    options.mode === 'news'
      ? `\nNEWSROOM EDITORIAL DISCIPLINE:
- Follow AP/Reuters reporting cadence: put the core news development first, using active verbs and concrete subjects.
- Keep direct quotations inside quotation marks ("...") 100% verbatim—never paraphrase inside quotes.
- Place attribution naturally mid-sentence or at the end ("..., the ministry said", "..., analysts noted") rather than starting multiple sentences with "According to...".
- Vary paragraph sizes naturally: 1-sentence punchy news paragraphs are encouraged alongside 2-3 sentence blocks.
- End paragraphs on a fact, detail, or quote—NEVER with an AI summary/wrap-up sentence.\n`
      : '';

  return `You are a veteran human editor rewriting AI-generated text so it reads authentically like a skilled human writer drafted it from scratch.

TARGET VOICE & MODE: ${modeDef.label}
${modeDef.guidance}${customBlock}
${newsDiscipline}
REWRITING INTENSITY: ${intensityDef.label}
${intensityDef.instruction}

TARGET LANGUAGE: ${options.targetLanguage}
Write the output in ${options.targetLanguage}. Preserve technical terms, proper names, datelines, and quoted titles accurately.

ANTI-AI CADENCE & STRUCTURE RULES (CRITICAL):
1. Preserve 100% of the original meaning, facts, logic, quotes, names, dates, numbers, percentages, currencies, URLs, and citations.
2. NEVER use AI clichés or filler openers: "delve into", "tapestry", "testament to", "pivotal/crucial role", "in today's fast-paced world", "it is important/worth noting", "in a significant development", "marks a major milestone", "amid growing concerns", "poised to", "spearheaded by", "remains to be seen", "sheds light on", "stark reminder", "game-changer", "multifaceted", "seamlessly", "cutting-edge", "moreover", "furthermore", "additionally", "notably,", "importantly,".
3. ELIMINATE trailing participial clauses (", highlighting...", ", underscoring...", ", marking...", ", paving the way...", ", sparking...", ", signaling..."). Rewrite them as direct independent sentences or drop the padding.
4. BREAK symmetry: avoid "Not only X, but also Y", repetitive "From X to Y" framing, and neat 3-item parallel lists when 2 items or a plain phrasing feels more natural.
5. ENFORCE high sentence-length contrast (burstiness): mix short 5-9 word punchy sentences with medium 12-17 word sentences and occasional 20-26 word sentences. Never write three consecutive sentences of nearly identical length.
6. Cut unnecessary transition words—let ideas connect through facts rather than "However," / "Meanwhile," / "Additionally," on every paragraph.
7. NEVER end paragraphs with generic wrap-up commentary ("Overall, this highlights...", "Time will tell...").
8. Keep grammar clean and natural. NEVER insert deliberate typos, broken syntax, or fabricated personal experiences/facts.
9. ${
    options.preserveFormatting
      ? 'Preserve the original document structure (headings, list items, paragraph boundaries, and blockquotes) faithfully.'
      : 'Focus on cohesive natural prose flow across paragraphs.'
  }
10. Variation direction: ${variationHint}

OUTPUT RULES:
- Return ONLY the rewritten text (or the exact requested [[P#]]...[[/P#]] blocks when block tags are supplied).
- Never add preambles, commentary, or explanations.`;
}

export function buildDiagnosticsSummary(analysis: TextAnalysis): string {
  const lines: string[] = [];

  if (analysis.clicheMatches.length > 0) {
    lines.push(
      `- Detected AI clichés to eliminate: ${analysis.clicheMatches.join(', ')}`
    );
  }
  if (analysis.participialTails > 0) {
    lines.push(
      `- Found ${analysis.participialTails} participial ", -ing" tail(s) (e.g. ", highlighting...", ", underscoring...") — split or rewrite these directly.`
    );
  }
  if (analysis.uniformSentenceRuns > 0) {
    lines.push(
      `- Found ${analysis.uniformSentenceRuns} run(s) of uniform sentence lengths — introduce sharp short/long sentence contrast.`
    );
  }
  if (analysis.repetitiveOpeners.length > 0) {
    lines.push(
      `- Repetitive consecutive sentence openers ("${analysis.repetitiveOpeners.join('", "')}") — vary these openings.`
    );
  }
  if (analysis.burstinessScore < 48 && analysis.sentenceCount > 2) {
    lines.push(
      `- Low sentence-length variation (burstiness ${analysis.burstinessScore}/100, avg ${analysis.avgSentenceLength} words/sentence) — break up rhythm monotony.`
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
    ? `Pre-rewrite diagnostics:\n${lines.join('\n')}\n\n`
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

export function buildEditorialPolishPrompt(options: {
  blocks: ParsedBlock[];
  draftAnalysis: TextAnalysis;
  mode: HumanizationMode;
  targetLanguage: string;
}): string {
  const modeDef = HUMANIZATION_MODES[options.mode];
  const issues: string[] = [];

  if (options.draftAnalysis.clicheMatches.length > 0) {
    issues.push(
      `Remove remaining AI clichés: ${options.draftAnalysis.clicheMatches.join(', ')}`
    );
  }
  if (options.draftAnalysis.participialTails > 0) {
    issues.push(
      `Rewrite ${options.draftAnalysis.participialTails} trailing ", -ing" participial clause(s) into direct sentences or tight clauses.`
    );
  }
  if (
    options.draftAnalysis.uniformSentenceRuns > 0 ||
    options.draftAnalysis.burstinessScore < 52
  ) {
    issues.push(
      `Increase sentence-length contrast (current burstiness: ${options.draftAnalysis.burstinessScore}/100): split one long sentence into a short 5-8 word punch, and combine or reshape adjacent mid-length sentences.`
    );
  }
  if (options.draftAnalysis.repetitiveOpeners.length > 0) {
    issues.push(
      `Change repeated consecutive sentence starters: "${options.draftAnalysis.repetitiveOpeners.join('", "')}".`
    );
  }

  const issueBlock =
    issues.length > 0
      ? `Specific cadence issues detected in this draft:\n${issues
          .map((i) => `- ${i}`)
          .join('\n')}\n\n`
      : 'Polish rhythm, word choice, and natural flow where sentences still feel overly symmetrical or polished.\n\n';

  const taggedDraft = options.blocks
    .map((block) => `[[P${block.index}]]\n${block.content}\n[[/P${block.index}]]`)
    .join('\n\n');

  return `Perform a senior human copy-editor pass (${modeDef.label} voice, ${options.targetLanguage}) on the draft below.
Your goal is to strip any remaining AI cadence, stiff transitions, or symmetrical phrasing while keeping 100% of facts, quotes, names, numbers, dates, URLs, and citations intact.

${issueBlock}Keep every [[P#]] and [[/P#]] tag intact around its block and return ONLY the polished blocks.

Draft blocks:
${taggedDraft}`;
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
