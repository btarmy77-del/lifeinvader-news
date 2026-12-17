import {
  ARTICLE_CATEGORIES,
  type WritingTone,
} from '../../shared/types.js';
import {
  normalizeCategory,
  validateArticle,
  validateRadioSummary,
} from '../../shared/validation.js';
import {
  getPublicSettings,
  getResolvedAISecrets,
  type ResolvedAISecrets,
} from './settingsService.js';

export class AIConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AIConfigurationError';
  }
}

interface ImageInput {
  buffer: Buffer;
  mimeType: string;
}

interface GeneratedArticlePayload {
  subjectName: string;
  category: string;
  identificationConfidence: 'high' | 'medium' | 'low';
  identificationWarning: string | null;
  aiAnalysisNotes: string;
  headline: string;
  paragraphs: string[];
  radioHeadline: string;
  radioSummaryBody: string;
}

function getActiveApiKey(secrets: ResolvedAISecrets): string {
  if (secrets.provider === 'gemini') return secrets.geminiApiKey;
  if (secrets.provider === 'openai') return secrets.openaiApiKey;
  return secrets.customApiKey;
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('AI response did not return valid JSON.');
  }
}

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
];

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callGeminiGenerateContent(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  images?: ImageInput[];
  jsonMode?: boolean;
}): Promise<string> {
  const parts: Array<Record<string, unknown>> = [{ text: params.userPrompt }];
  for (const img of params.images || []) {
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.buffer.toString('base64'),
      },
    });
  }

  const generationConfig: Record<string, unknown> = {
    temperature: params.temperature,
  };
  if (params.jsonMode) {
    generationConfig.responseMimeType = 'application/json';
  }

  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: params.systemPrompt }] },
    contents: [{ role: 'user', parts }],
    generationConfig,
  });

  const candidateModels = Array.from(
    new Set([params.model, ...GEMINI_FALLBACK_MODELS])
  );

  let lastError = 'Gemini API request failed.';

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const candidateModel = candidateModels[mIdx];
    const encodedModel = encodeURIComponent(candidateModel);
    const endpoints = params.apiKey.startsWith('AQ.')
      ? [
          `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodedModel}:generateContent`,
          `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`,
        ]
      : [
          `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`,
        ];

    const maxAttempts = mIdx === 0 ? 2 : 1;
    let shouldTryNextModel = false;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (attempt > 0) {
        await delay(1300);
      }

      for (const url of endpoints) {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': params.apiKey,
          },
          body,
        });

        const data = (await res.json().catch(() => ({}))) as {
          error?: { message?: string };
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };

        if (res.ok) {
          const text = data.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || '')
            .join('')
            .trim();
          if (!text) {
            throw new Error('Gemini returned an empty response.');
          }
          return text;
        }

        lastError = `Gemini API error (${res.status}): ${
          data.error?.message || res.statusText
        }`;

        if (res.status === 503 || res.status === 429 || res.status === 404) {
          shouldTryNextModel = true;
        } else if (res.status === 401 || res.status === 403) {
          // Only stop immediately on auth failure after trying both AQ endpoints
          continue;
        }
      }

      if (!shouldTryNextModel) {
        throw new Error(lastError);
      }
    }
  }

  throw new Error(lastError);
}

async function callAIModel(params: {
  systemPrompt: string;
  userPrompt: string;
  images?: ImageInput[];
  temperatureOverride?: number;
}): Promise<string> {
  const secrets = await getResolvedAISecrets();
  const apiKey = getActiveApiKey(secrets);
  if (!apiKey) {
    throw new AIConfigurationError(
      `No API key configured for provider "${secrets.provider}". Please add your API key in Settings or .env.`
    );
  }

  const temperature = params.temperatureOverride ?? secrets.temperature;

  if (secrets.provider === 'gemini') {
    return callGeminiGenerateContent({
      apiKey,
      model: secrets.model || 'gemini-3.5-flash-lite',
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      temperature,
      images: params.images,
      jsonMode: true,
    });
  }

  // OpenAI or Custom OpenAI-compatible API
  const baseUrl =
    secrets.provider === 'custom' && secrets.baseUrl
      ? secrets.baseUrl.replace(/\/+$/, '')
      : 'https://api.openai.com/v1';
  const model = secrets.model || 'gpt-4o';

  const userContent: Array<Record<string, unknown>> = [
    { type: 'text', text: params.userPrompt },
  ];
  for (const img of params.images || []) {
    const b64 = img.buffer.toString('base64');
    userContent.push({
      type: 'image_url',
      image_url: {
        url: `data:${img.mimeType};base64,${b64}`,
        detail: secrets.imageDetail || 'high',
      },
    });
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  });

  const data = (await res.json()) as {
    error?: { message?: string };
    choices?: Array<{ message?: { content?: string } }>;
  };

  if (!res.ok) {
    throw new Error(
      `AI Provider error (${res.status}): ${data.error?.message || res.statusText}`
    );
  }
  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error('AI provider returned an empty response.');
  }
  return text;
}

function buildLifeInvaderSystemPrompt(params: {
  reporter: string;
  minChars: number;
  maxChars: number;
  requiredParagraphs: number;
  radioMinWords: number;
  radioMaxWords: number;
  styleInstructions: string;
}): string {
  const targetMid = Math.round((params.radioMinWords + params.radioMaxWords) / 2);

  return `You are a senior investigative journalist and newsroom editor at LifeInvader News in Los Santos (GTA 5 / FiveM universe).

MANDATORY EDITORIAL RULES:
1. Analyze the provided screenshot(s) carefully: read visible signage, storefront branding, logos, architectural landmarks, uniforms, vehicles, interiors, and scene activity.
2. ONE SUBJECT PER ARTICLE: Write exclusively about the single primary business, location, event, organization, or subject shown.
3. ZERO FABRICATION: Never invent business ownership, pricing, historical founding dates, unshown services, quotes, or events not visible or directly established by the screenshot and user-provided context.
4. UNCLEAR SUBJECTS: If signage or subject identity is blurry, partial, or ambiguous, set "identificationConfidence" to "low" and write a concise "identificationWarning" asking the editor to confirm the subject, while strictly describing only what is visibly observable.
5. EXACT FORMAT:
   - "headline": A unique, professional, neutral newspaper headline (no clickbait, no excessive adjectives).
   - "paragraphs": An array of EXACTLY ${params.requiredParagraphs} distinct, well-crafted journalistic paragraphs.
   - Character budget: When the ${params.requiredParagraphs} paragraphs are joined with "\\n\\n", the total character count (including spaces) MUST be strictly between ${params.minChars} and ${params.maxChars} characters (target ~1,050 to 1,450 characters so there is comfortable margin).
   - Do NOT include "Reported By:" in the paragraphs array.
   - Do NOT repeat templated openings across paragraphs; vary sentence structure naturally.
6. CATEGORY: Choose exactly one from: ${ARTICLE_CATEGORIES.join(', ')}.
7. RADIO SUMMARY:
   - "radioHeadline": Same as or tightly aligned with the article headline.
   - "radioSummaryBody": A crisp, broadcast-ready summary explaining the key facts of the article only (no new info).
   - IMPORTANT WORD LIMIT: "radioSummaryBody" MUST be strictly between ${params.radioMinWords} and ${params.radioMaxWords} words (target ~${targetMid} words). The greeting, headline, reporter credit ("${params.reporter}"), and closing are added outside "radioSummaryBody" and do not count toward this ${params.radioMinWords}–${params.radioMaxWords} word body requirement.
8. ADDITIONAL NEWSROOM STYLE NOTES: ${params.styleInstructions || 'Neutral, factual newspaper journalism.'}

Respond strictly as a JSON object.`;
}

export async function generateArticleFromImages(params: {
  images: ImageInput[];
  subjectHint?: string;
  isExplicitGroup?: boolean;
}): Promise<{
  subjectName: string;
  category: ReturnType<typeof normalizeCategory>;
  identificationConfidence: 'high' | 'medium' | 'low';
  identificationWarning: string | null;
  aiAnalysisNotes: string;
  headline: string;
  paragraphs: string[];
  radioHeadline: string;
  radioSummaryBody: string;
  reporterName: string;
}> {
  const settings = await getPublicSettings();
  const systemPrompt = buildLifeInvaderSystemPrompt({
    reporter: settings.defaultReporter,
    minChars: settings.minCharacters,
    maxChars: settings.maxCharacters,
    requiredParagraphs: settings.requiredParagraphs,
    radioMinWords: settings.radioMinWords,
    radioMaxWords: settings.radioMaxWords,
    styleInstructions: settings.aiStyleInstructions,
  });

  const userPrompt = `Analyze the attached GTA 5 / FiveM screenshot${
    params.images.length > 1 ? 's (explicitly grouped by editor for one subject)' : ''
  }.
${params.subjectHint ? `Editor-provided subject hint/clarification: "${params.subjectHint}"` : ''}

Return JSON with this exact schema:
{
  "subjectName": "Identified business, location, event, or subject name",
  "category": "One of the 8 allowed categories",
  "identificationConfidence": "high | medium | low",
  "identificationWarning": null or "string warning if subject identity is uncertain",
  "aiAnalysisNotes": "Brief factual list of visible signage, landmarks, and visual clues observed",
  "headline": "Unique professional newspaper headline",
  "paragraphs": ["Paragraph 1", "Paragraph 2", "Paragraph 3", "Paragraph 4"],
  "radioHeadline": "Headline for radio broadcast",
  "radioSummaryBody": "Natural radio summary of the article strictly between ${settings.radioMinWords} and ${settings.radioMaxWords} words"
}`;

  let raw = await callAIModel({
    systemPrompt,
    userPrompt,
    images: params.images,
  });
  let parsed = extractJsonObject(raw) as GeneratedArticlePayload;

  // Programmatic validation + automatic correction loop (up to 2 retries)
  for (let attempt = 0; attempt < 3; attempt++) {
    const paragraphs = Array.isArray(parsed.paragraphs)
      ? parsed.paragraphs.map((p) => String(p).trim()).filter(Boolean)
      : [];
    const headline = String(parsed.headline || '').trim();
    const radioHeadline = String(parsed.radioHeadline || headline).trim();
    const radioSummaryBody = String(parsed.radioSummaryBody || '').trim();

    const articleCheck = validateArticle({
      headline,
      paragraphs,
      reporterName: settings.defaultReporter,
      minChars: settings.minCharacters,
      maxChars: settings.maxCharacters,
      requiredParagraphs: settings.requiredParagraphs,
    });

    const radioCheck = validateRadioSummary({
      headline: radioHeadline,
      summaryBody: radioSummaryBody,
      reporterName: settings.defaultReporter,
      introTemplate: settings.radioIntroTemplate,
      creditTemplate: settings.radioCreditTemplate,
      closingTemplate: settings.radioClosingTemplate,
      minWords: settings.radioMinWords,
      maxWords: settings.radioMaxWords,
    });

    if (articleCheck.isValid && radioCheck.isValid) {
      return {
        subjectName: String(parsed.subjectName || 'Unidentified Subject').trim(),
        category: normalizeCategory(String(parsed.category || 'General News')),
        identificationConfidence:
          parsed.identificationConfidence === 'low' ||
          parsed.identificationConfidence === 'medium'
            ? parsed.identificationConfidence
            : 'high',
        identificationWarning: parsed.identificationWarning
          ? String(parsed.identificationWarning).trim()
          : null,
        aiAnalysisNotes: String(parsed.aiAnalysisNotes || '').trim(),
        headline,
        paragraphs,
        radioHeadline,
        radioSummaryBody,
        reporterName: settings.defaultReporter,
      };
    }

    if (attempt === 2) {
      const allErrors = [...articleCheck.errors, ...radioCheck.errors];
      throw new Error(
        `AI output failed programmatic validation after automatic correction retries: ${allErrors.join(
          ' '
        )}`
      );
    }

    const fixPrompt = `Your previous JSON failed LifeInvader programmatic validation:
Errors:
${[...articleCheck.errors, ...radioCheck.errors].map((e) => `- ${e}`).join('\n')}

Current metrics:
- Paragraph count: ${articleCheck.paragraphCount} (MUST be ${settings.requiredParagraphs})
- Joined 4-paragraph character count: ${articleCheck.characterCount} (MUST be ${settings.minCharacters}..${settings.maxCharacters})
- Radio summary body ("radioSummaryBody") words: ${radioCheck.summaryBodyWordCount} (MUST be ${settings.radioMinWords}..${settings.radioMaxWords} words)

Previous JSON:
${JSON.stringify(parsed, null, 2)}

Revise and return the corrected JSON strictly satisfying ALL length, paragraph, and word rules while keeping only factual details visible in the scene.`;

    raw = await callAIModel({
      systemPrompt,
      userPrompt: fixPrompt,
      images: params.images,
      temperatureOverride: 0.25,
    });
    parsed = extractJsonObject(raw) as GeneratedArticlePayload;
  }

  throw new Error('Unexpected validation exit.');
}

export async function assistArticleEdit(params: {
  action:
    | 'improve_grammar'
    | 'rewrite_naturally'
    | 'shorten'
    | 'expand'
    | 'change_tone'
    | 'regenerate_paragraph';
  headline: string;
  subjectName: string;
  paragraphs: string[];
  reporterName: string;
  tone?: WritingTone;
  paragraphIndex?: number;
  image?: ImageInput | null;
}): Promise<{ headline: string; paragraphs: string[] }> {
  const settings = await getPublicSettings();
  const systemPrompt = buildLifeInvaderSystemPrompt({
    reporter: params.reporterName || settings.defaultReporter,
    minChars: settings.minCharacters,
    maxChars: settings.maxCharacters,
    requiredParagraphs: settings.requiredParagraphs,
    radioMinWords: settings.radioMinWords,
    radioMaxWords: settings.radioMaxWords,
    styleInstructions: settings.aiStyleInstructions,
  });

  const actionInstructions: Record<typeof params.action, string> = {
    improve_grammar:
      'Fix grammar, punctuation, and sentence clarity across all 4 paragraphs without changing facts or adding exaggeration.',
    rewrite_naturally:
      'Rewrite the 4 paragraphs in fresh, natural human journalistic prose, removing any stiff or repetitive phrasing while preserving all facts.',
    shorten: `Make the 4 paragraphs more concise while strictly keeping the combined character count between ${settings.minCharacters} and ${settings.maxCharacters} characters (target ~800–1,050 chars).`,
    expand: `Enrich the 4 paragraphs with clear journalistic context grounded in the existing facts/image while strictly keeping the combined character count between ${settings.minCharacters} and ${settings.maxCharacters} characters (target ~1,450–1,800 chars).`,
    change_tone: `Rewrite the 4 paragraphs in a "${params.tone || 'Journalistic'}" newspaper tone while staying factual and non-sensational.`,
    regenerate_paragraph: `Regenerate ONLY paragraph index ${
      params.paragraphIndex ?? 0
    } (1-based paragraph #${
      (params.paragraphIndex ?? 0) + 1
    }) so it flows seamlessly with the other three paragraphs, keeping the total 4-paragraph length between ${
      settings.minCharacters
    } and ${settings.maxCharacters} characters.`,
  };

  const userPrompt = `Perform this editorial action: ${actionInstructions[params.action]}

Subject: ${params.subjectName}
Headline: ${params.headline}
Current 4 Paragraphs:
${JSON.stringify(params.paragraphs, null, 2)}

Return ONLY valid JSON:
{
  "headline": "${params.headline.replace(/"/g, '\\"')}",
  "paragraphs": ["Paragraph 1", "Paragraph 2", "Paragraph 3", "Paragraph 4"]
}`;

  let raw = await callAIModel({
    systemPrompt,
    userPrompt,
    images: params.image ? [params.image] : undefined,
  });
  let parsed = extractJsonObject(raw) as {
    headline?: string;
    paragraphs?: string[];
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const headline = String(parsed.headline || params.headline).trim();
    const paragraphs = Array.isArray(parsed.paragraphs)
      ? parsed.paragraphs.map((p) => String(p).trim()).filter(Boolean)
      : [];

    const check = validateArticle({
      headline,
      paragraphs,
      reporterName: params.reporterName || settings.defaultReporter,
      minChars: settings.minCharacters,
      maxChars: settings.maxCharacters,
      requiredParagraphs: settings.requiredParagraphs,
    });

    if (check.isValid) {
      return { headline, paragraphs };
    }
    if (attempt === 2) {
      throw new Error(
        `AI edit failed validation: ${check.errors.join(' ')}`
      );
    }

    raw = await callAIModel({
      systemPrompt,
      userPrompt: `Fix validation errors (${check.errors.join('; ')}). Current length is ${
        check.characterCount
      } chars, paragraph count is ${
        check.paragraphCount
      }. Must be ${settings.requiredParagraphs} paragraphs and ${settings.minCharacters}..${settings.maxCharacters} chars.\n\nPrevious JSON:\n${JSON.stringify(
        parsed
      )}`,
      temperatureOverride: 0.25,
    });
    parsed = extractJsonObject(raw) as { headline?: string; paragraphs?: string[] };
  }

  throw new Error('Failed to validate AI edit.');
}

export async function generateRadioSummaryFromArticle(params: {
  headline: string;
  paragraphs: string[];
  reporterName: string;
}): Promise<{ radioHeadline: string; radioSummaryBody: string }> {
  const settings = await getPublicSettings();
  const reporter = params.reporterName || settings.defaultReporter;
  const targetMid = Math.round(
    (settings.radioMinWords + settings.radioMaxWords) / 2
  );

  const systemPrompt = `You are a LifeInvader Radio broadcast writer in Los Santos. Summarize the supplied newspaper article accurately without adding any outside facts.
"radioSummaryBody" MUST be strictly between ${settings.radioMinWords} and ${settings.radioMaxWords} words (aim for ~${targetMid} words).
Do NOT include the LifeInvader greeting, closing, or "Read more..." line inside "radioSummaryBody" — those are templated separately.
Return strictly JSON: { "radioHeadline": "...", "radioSummaryBody": "..." }`;

  const userPrompt = `Article Headline: ${params.headline}
Article Body:
${params.paragraphs.join('\n\n')}`;

  let raw = await callAIModel({ systemPrompt, userPrompt });
  let parsed = extractJsonObject(raw) as {
    radioHeadline?: string;
    radioSummaryBody?: string;
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const radioHeadline = String(parsed.radioHeadline || params.headline).trim();
    const radioSummaryBody = String(parsed.radioSummaryBody || '').trim();
    const check = validateRadioSummary({
      headline: radioHeadline,
      summaryBody: radioSummaryBody,
      reporterName: reporter,
      introTemplate: settings.radioIntroTemplate,
      creditTemplate: settings.radioCreditTemplate,
      closingTemplate: settings.radioClosingTemplate,
      minWords: settings.radioMinWords,
      maxWords: settings.radioMaxWords,
    });
    if (check.isValid) {
      return { radioHeadline, radioSummaryBody };
    }
    if (attempt === 2) {
      throw new Error(
        `Radio summary failed word count validation after retries: ${check.errors.join(' ')}`
      );
    }
    raw = await callAIModel({
      systemPrompt,
      userPrompt: `Your "radioSummaryBody" had ${check.summaryBodyWordCount} words, which violates the ${settings.radioMinWords}–${settings.radioMaxWords} word requirement (${check.errors.join('; ')}). Rewrite "radioSummaryBody" so it has ~${targetMid} words (strictly between ${settings.radioMinWords} and ${settings.radioMaxWords} words) while keeping the core facts.\n\nPrevious:\n${JSON.stringify(
        parsed
      )}`,
      temperatureOverride: 0.2,
    });
    parsed = extractJsonObject(raw) as {
      radioHeadline?: string;
      radioSummaryBody?: string;
    };
  }

  throw new Error('Radio summary generation failed.');
}

export async function testAIConnection(): Promise<{
  ok: boolean;
  provider: string;
  model: string;
  message: string;
}> {
  const secrets = await getResolvedAISecrets();
  const key = getActiveApiKey(secrets);
  if (!key) {
    return {
      ok: false,
      provider: secrets.provider,
      model: secrets.model,
      message: `No API key configured for ${secrets.provider}.`,
    };
  }

  const responseText = await callAIModel({
    systemPrompt: 'Return strictly JSON: {"status":"ok","station":"LifeInvader"}',
    userPrompt: 'Respond with the status JSON.',
    temperatureOverride: 0,
  });
  extractJsonObject(responseText);
  return {
    ok: true,
    provider: secrets.provider,
    model: secrets.model,
    message: `Connected successfully to ${secrets.provider} (${secrets.model}).`,
  };
}
