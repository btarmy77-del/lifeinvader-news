import { analyzeText } from './analyzer.js';
import type {
  QualityCheckItem,
  QualityReport,
  TextAnalysis,
} from './types.js';

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function runQualityAssurance(options: {
  sourceAnalysis: TextAnalysis;
  outputText: string;
  preserveFormatting: boolean;
}): { outputAnalysis: TextAnalysis; quality: QualityReport } {
  const { sourceAnalysis, outputText, preserveFormatting } = options;
  const outputAnalysis = analyzeText(outputText);

  const normalizedOutput = outputText.toLowerCase();

  const missingNumbers = sourceAnalysis.protectedEntities.numbers.filter(
    (num) => !normalizedOutput.includes(normalizeToken(num))
  );

  const missingCitations = sourceAnalysis.protectedEntities.citations.filter(
    (cit) => !normalizedOutput.includes(normalizeToken(cit))
  );

  const missingUrls = sourceAnalysis.protectedEntities.urls.filter(
    (url) => !normalizedOutput.includes(normalizeToken(url))
  );

  const paragraphCountPreserved =
    !preserveFormatting ||
    sourceAnalysis.paragraphCount === 0 ||
    outputAnalysis.paragraphCount === sourceAnalysis.paragraphCount;

  const lengthRatio =
    sourceAnalysis.wordCount > 0
      ? Number((outputAnalysis.wordCount / sourceAnalysis.wordCount).toFixed(2))
      : 1;

  const lengthReasonable = lengthRatio >= 0.65 && lengthRatio <= 1.45;
  const burstinessDelta =
    outputAnalysis.burstinessScore - sourceAnalysis.burstinessScore;

  const checks: QualityCheckItem[] = [
    {
      id: 'facts-numbers',
      label: 'Numbers & metrics preserved',
      passed: missingNumbers.length === 0,
      detail:
        missingNumbers.length === 0
          ? sourceAnalysis.protectedEntities.numbers.length > 0
            ? `All ${sourceAnalysis.protectedEntities.numbers.length} numeric values preserved.`
            : 'No numeric anchors in source.'
          : `Missing numeric value(s): ${missingNumbers.join(', ')}`,
    },
    {
      id: 'citations-urls',
      label: 'Citations & links intact',
      passed: missingCitations.length === 0 && missingUrls.length === 0,
      detail:
        missingCitations.length === 0 && missingUrls.length === 0
          ? 'All citations and URLs retained.'
          : `Missing: ${[...missingCitations, ...missingUrls].join(', ')}`,
    },
    {
      id: 'structure',
      label: 'Structure & formatting',
      passed: paragraphCountPreserved,
      detail: paragraphCountPreserved
        ? `Paragraph structure preserved (${outputAnalysis.paragraphCount} blocks).`
        : `Block count changed from ${sourceAnalysis.paragraphCount} to ${outputAnalysis.paragraphCount}.`,
    },
    {
      id: 'completeness',
      label: 'Information completeness',
      passed: lengthReasonable,
      detail: lengthReasonable
        ? `Length ratio ${Math.round(lengthRatio * 100)}% of original.`
        : `Length shifted noticeably (${Math.round(lengthRatio * 100)}% of original) — review for missing or padded details.`,
    },
    {
      id: 'cliches',
      label: 'AI cliché & cadence cleanup',
      passed:
        outputAnalysis.clicheMatches.length === 0 &&
        outputAnalysis.participialTails === 0,
      detail:
        outputAnalysis.clicheMatches.length === 0 &&
        outputAnalysis.participialTails === 0
          ? `Clean phrasing (stylistic AI-cadence score: ${outputAnalysis.aiCadenceScore}/100).`
          : [
              outputAnalysis.clicheMatches.length > 0
                ? `Clichés: ${outputAnalysis.clicheMatches.join(', ')}`
                : '',
              outputAnalysis.participialTails > 0
                ? `${outputAnalysis.participialTails} participial ", -ing" tail(s)`
                : '',
            ]
              .filter(Boolean)
              .join(' • '),
    },
  ];

  const warnings: string[] = [];
  if (missingNumbers.length > 0) {
    warnings.push(`Check missing number(s): ${missingNumbers.join(', ')}`);
  }
  if (missingCitations.length > 0) {
    warnings.push(`Check missing citation(s): ${missingCitations.join(', ')}`);
  }
  if (missingUrls.length > 0) {
    warnings.push(`Check missing URL(s): ${missingUrls.join(', ')}`);
  }
  if (!lengthReasonable) {
    warnings.push(
      `Output length is ${Math.round(lengthRatio * 100)}% of the source; verify no detail was dropped.`
    );
  }
  if (outputAnalysis.clicheMatches.length > 0) {
    warnings.push(
      `Detected remaining generic phrasing: ${outputAnalysis.clicheMatches.join(', ')}`
    );
  }
  if (outputAnalysis.participialTails > 0) {
    warnings.push(
      `Found ${outputAnalysis.participialTails} ", -ing" participial clause tail(s) common in AI drafts.`
    );
  }

  const passedCount = checks.filter((c) => c.passed).length;
  const overallScore = Math.round((passedCount / checks.length) * 100);

  return {
    outputAnalysis,
    quality: {
      overallScore,
      missingNumbers,
      missingCitations,
      missingUrls,
      paragraphCountPreserved,
      lengthRatio,
      inputBurstiness: sourceAnalysis.burstinessScore,
      outputBurstiness: outputAnalysis.burstinessScore,
      burstinessDelta,
      inputAiCadence: sourceAnalysis.aiCadenceScore,
      outputAiCadence: outputAnalysis.aiCadenceScore,
      checks,
      warnings,
    },
  };
}
