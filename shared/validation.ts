import {
  ARTICLE_CATEGORIES,
  type ArticleCategory,
  type ArticleValidationResult,
  type RadioValidationResult,
} from './types.js';

export const DEFAULT_REPORTER = 'Mortal IceBerg';
export const DEFAULT_MIN_CHARS = 700;
export const DEFAULT_MAX_CHARS = 2000;
export const DEFAULT_PARAGRAPH_COUNT = 4;
export const DEFAULT_RADIO_MIN_WORDS = 85;
export const DEFAULT_RADIO_MAX_WORDS = 100;

export const DEFAULT_RADIO_INTRO =
  'Good day, dear citizens of Los Santos! You are listening to radio station LifeInvader! 📻';
export const DEFAULT_RADIO_CREDIT_TEMPLATE =
  'Read more in our recently published article by {{reporter}}.';
export const DEFAULT_RADIO_CLOSING =
  'Thank you for listening to radio station LifeInvader. Have a wonderful day, Los Santos! ☀️';

export function normalizeCategory(input: string): ArticleCategory {
  const lower = input.trim().toLowerCase();
  const exact = ARTICLE_CATEGORIES.find((c) => c.toLowerCase() === lower);
  if (exact) return exact;
  if (lower.includes('business') || lower.includes('store') || lower.includes('shop') || lower.includes('bank') || lower.includes('restaurant')) {
    return 'Businesses';
  }
  if (lower.includes('gov') || lower.includes('police') || lower.includes('city hall') || lower.includes('department')) {
    return 'Government Departments';
  }
  if (lower.includes('event') || lower.includes('festival') || lower.includes('race') || lower.includes('gathering')) {
    return 'Events';
  }
  if (lower.includes('org') || lower.includes('club') || lower.includes('union') || lower.includes('foundation')) {
    return 'Organizations';
  }
  if (lower.includes('community') || lower.includes('neighborhood') || lower.includes('citizen')) {
    return 'Community News';
  }
  if (lower.includes('entertain') || lower.includes('music') || lower.includes('club') || lower.includes('cinema') || lower.includes('venue')) {
    return 'Entertainment';
  }
  if (lower.includes('public') || lower.includes('hospital') || lower.includes('ems') || lower.includes('transit') || lower.includes('service')) {
    return 'Public Services';
  }
  return 'General News';
}

export function splitParagraphs(text: string): string[] {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.replace(/\s*\r?\n\s*/g, ' ').trim())
    .filter((p) => p.length > 0 && !/^Reported By:/i.test(p));
}

export function formatReporterCredit(reporterName: string): string {
  const clean = reporterName.trim() || DEFAULT_REPORTER;
  return `Reported By: ${clean}`;
}

export function formatFullArticleText(
  headline: string,
  paragraphs: string[],
  reporterName: string
): string {
  const body = paragraphs.map((p) => p.trim()).filter(Boolean).join('\n\n');
  return `${headline.trim()}\n\n${body}\n\n${formatReporterCredit(reporterName)}`;
}

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function buildRadioBroadcast(params: {
  headline: string;
  summaryBody: string;
  radioLink?: string;
  reporterName?: string;
  introTemplate?: string;
  creditTemplate?: string;
  closingTemplate?: string;
  markdown?: boolean;
}): string {
  const reporter = (params.reporterName || DEFAULT_REPORTER).trim() || DEFAULT_REPORTER;
  const intro = (params.introTemplate || DEFAULT_RADIO_INTRO).trim();
  const creditRaw = (params.creditTemplate || DEFAULT_RADIO_CREDIT_TEMPLATE)
    .replace(/\{\{reporter\}\}/g, params.markdown ? `**${reporter}**` : reporter)
    .trim();
  const closing = (params.closingTemplate || DEFAULT_RADIO_CLOSING).trim();
  const headline = params.headline.trim();
  const summary = params.summaryBody.trim();
  const linkLine = params.radioLink?.trim() ? `🔗 ${params.radioLink.trim()}` : '';

  if (params.markdown) {
    return [
      `**${intro}**`,
      `**${headline}**`,
      summary,
      creditRaw,
      ...(linkLine ? [linkLine] : []),
      `**${closing}**`,
    ].join('\n\n');
  }

  return [
    intro,
    headline,
    summary,
    creditRaw,
    ...(linkLine ? [linkLine] : []),
    closing,
  ].join('\n\n');
}

export function validateArticle(params: {
  headline: string;
  paragraphs: string[];
  reporterName: string;
  minChars?: number;
  maxChars?: number;
  requiredParagraphs?: number;
}): ArticleValidationResult {
  const minChars = params.minChars ?? DEFAULT_MIN_CHARS;
  const maxChars = params.maxChars ?? DEFAULT_MAX_CHARS;
  const requiredParagraphs = params.requiredParagraphs ?? DEFAULT_PARAGRAPH_COUNT;

  const cleanParagraphs = params.paragraphs.map((p) => p.trim()).filter(Boolean);
  const bodyText = cleanParagraphs.join('\n\n');
  const characterCount = bodyText.length;
  const credit = formatReporterCredit(params.reporterName);
  const totalWithCreditCount = `${bodyText}\n\n${credit}`.length;
  const hasHeadline = params.headline.trim().length > 0;
  const hasReporter = params.reporterName.trim().length > 0;

  const errors: string[] = [];
  const warnings: string[] = [];

  if (!hasHeadline) {
    errors.push('Article headline is required.');
  }
  if (cleanParagraphs.length !== requiredParagraphs) {
    errors.push(
      `Article must contain exactly ${requiredParagraphs} paragraphs (currently ${cleanParagraphs.length}).`
    );
  }
  if (characterCount < minChars) {
    errors.push(
      `Article body is too short: ${characterCount} characters (minimum ${minChars}).`
    );
  }
  if (characterCount > maxChars) {
    errors.push(
      `Article body is too long: ${characterCount} characters (maximum ${maxChars}).`
    );
  }
  if (!hasReporter) {
    errors.push('Reporter credit is required.');
  }

  if (characterCount >= minChars && characterCount < minChars + 80) {
    warnings.push('Article is close to the minimum character threshold.');
  }
  if (characterCount <= maxChars && characterCount > maxChars - 80) {
    warnings.push('Article is approaching the 2,000 character limit.');
  }

  return {
    isValid: errors.length === 0,
    characterCount,
    totalWithCreditCount,
    paragraphCount: cleanParagraphs.length,
    hasHeadline,
    hasReporter,
    errors,
    warnings,
  };
}

export function validateRadioSummary(params: {
  headline: string;
  summaryBody: string;
  reporterName?: string;
  introTemplate?: string;
  creditTemplate?: string;
  closingTemplate?: string;
  minWords?: number;
  maxWords?: number;
}): RadioValidationResult {
  const minWords = params.minWords ?? DEFAULT_RADIO_MIN_WORDS;
  const maxWords = params.maxWords ?? DEFAULT_RADIO_MAX_WORDS;
  const reporter = (params.reporterName || DEFAULT_REPORTER).trim() || DEFAULT_REPORTER;
  const intro = (params.introTemplate || DEFAULT_RADIO_INTRO).trim();
  const closing = (params.closingTemplate || DEFAULT_RADIO_CLOSING).trim();
  const fullPlain = buildRadioBroadcast({
    headline: params.headline,
    summaryBody: params.summaryBody,
    reporterName: reporter,
    introTemplate: intro,
    creditTemplate: params.creditTemplate,
    closingTemplate: closing,
    markdown: false,
  });

  const totalWordCount = countWords(fullPlain);
  const summaryBodyWordCount = countWords(params.summaryBody);
  const hasHeadline = params.headline.trim().length > 0;
  const hasSummaryBody = params.summaryBody.trim().length > 0;
  const hasReporterCredit = fullPlain.toLowerCase().includes(reporter.toLowerCase());
  const hasGreeting = fullPlain.includes(intro);
  const hasClosing = fullPlain.includes(closing);

  const errors: string[] = [];
  if (!hasHeadline) errors.push('Radio headline is required.');
  if (!hasSummaryBody) errors.push('Radio summary body is required.');
  if (summaryBodyWordCount < minWords) {
    errors.push(
      `Radio summary body is too short: ${summaryBodyWordCount} words (minimum ${minWords} words).`
    );
  }
  if (summaryBodyWordCount > maxWords) {
    errors.push(
      `Radio summary body exceeds ${maxWords} words (currently ${summaryBodyWordCount} words).`
    );
  }
  if (!hasReporterCredit) {
    errors.push(`Radio summary must credit ${reporter}.`);
  }

  return {
    isValid: errors.length === 0,
    totalWordCount,
    summaryBodyWordCount,
    hasHeadline,
    hasSummaryBody,
    hasReporterCredit,
    hasGreeting,
    hasClosing,
    errors,
  };
}
