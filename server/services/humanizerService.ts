import crypto from 'node:crypto';
import {
  analyzeText,
  parseFormattingBlocks,
  reconstructFormattedText,
  type ParsedBlock,
} from '../../shared/humanizer/analyzer.js';
import { planDocumentChunks } from '../../shared/humanizer/chunker.js';
import {
  HUMANIZATION_MODES,
  INTENSITY_GUIDANCE,
} from '../../shared/humanizer/modes.js';
import {
  buildEditorialPolishPrompt,
  buildRepairPrompt,
  buildSingleParagraphPrompt,
  buildStructuredChunkPrompt,
  buildSystemPrompt,
  parseTaggedBlocks,
} from '../../shared/humanizer/prompts.js';
import { runQualityAssurance } from '../../shared/humanizer/qa.js';
import type {
  HumanizeRequestPayload,
  HumanizeResponsePayload,
  ModelTier,
  ParagraphSegment,
  VariationResult,
} from '../../shared/humanizer/types.js';
import { getResolvedAISecrets } from './settingsService.js';
import { envConfig } from '../config.js';
import {
  AIConfigurationError,
  callGeminiGenerateContent,
} from './aiService.js';

function clampTemperature(value: number): number {
  return Math.max(0.2, Math.min(1.0, Number(value.toFixed(2))));
}

function stripLeadingPrefixIfEchoed(
  rewritten: string,
  block: ParsedBlock
): string {
  if (!block.prefix) return rewritten.trim();
  const trimmed = rewritten.trim();
  if (trimmed.startsWith(block.prefix)) {
    return trimmed.slice(block.prefix.length).trim();
  }
  if (block.type === 'heading') {
    return trimmed.replace(/^#{1,6}\s+/, '').trim();
  }
  if (block.type === 'list-item') {
    return trimmed.replace(/^(?:[-*+]|\d+\.)\s+/, '').trim();
  }
  if (block.type === 'blockquote') {
    return trimmed.replace(/^>\s+/, '').trim();
  }
  return trimmed;
}

function resolveModelForTier(
  provider: string,
  configuredModel: string,
  tier?: ModelTier
): string {
  if (!tier || tier === 'default') return configuredModel;
  if (provider === 'gemini') {
    return tier === 'pro' ? 'gemini-3.6-flash' : 'gemini-3.5-flash-lite';
  }
  if (provider === 'openai') {
    return tier === 'pro' ? 'gpt-4.1' : 'gpt-4o-mini';
  }
  return configuredModel;
}

async function completeTextWithConfiguredProvider(params: {
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  modelTier?: ModelTier;
}): Promise<{ text: string; providerId: string; model: string }> {
  const secrets = await getResolvedAISecrets();
  const apiKey =
    secrets.provider === 'gemini'
      ? secrets.geminiApiKey
      : secrets.provider === 'openai'
      ? secrets.openaiApiKey
      : secrets.customApiKey;

  if (!apiKey) {
    throw new AIConfigurationError(
      `No API key configured for provider "${secrets.provider}". Please add your API key in Settings or .env.`
    );
  }

  if (secrets.provider === 'gemini') {
    const model = resolveModelForTier(
      'gemini',
      secrets.model || 'gemini-3.5-flash-lite',
      params.modelTier
    );
    const text = await callGeminiGenerateContent({
      apiKey,
      model,
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      temperature: params.temperature,
      jsonMode: false,
    });
    return { text, providerId: 'gemini', model };
  }

  const baseUrl =
    secrets.provider === 'custom' && secrets.baseUrl
      ? secrets.baseUrl.replace(/\/+$/, '')
      : 'https://api.openai.com/v1';
  const model = resolveModelForTier(
    secrets.provider,
    secrets.model || 'gpt-4o',
    params.modelTier
  );

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: params.temperature,
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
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
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error('AI provider returned an empty humanization response.');
  }
  return { text, providerId: secrets.provider, model };
}

export async function runHumanizerPipeline(
  request: HumanizeRequestPayload
): Promise<HumanizeResponsePayload> {
  if (!envConfig.humanizerAiEnabled) {
    throw new Error(
      'AI Humanizer is paused to prevent API token usage. Set HUMANIZER_AI_ENABLED=true to re-enable.'
    );
  }
  const startedAt = Date.now();
  const inputAnalysis = analyzeText(request.text);
  const detectedLanguage = inputAnalysis.detectedLanguage;

  const effectiveLanguage =
    request.targetLanguage && request.targetLanguage !== 'Auto-detect'
      ? request.targetLanguage
      : detectedLanguage.name;

  const blocks = parseFormattingBlocks(request.text);
  const modeDef = HUMANIZATION_MODES[request.mode];
  const intensityDef = INTENSITY_GUIDANCE[request.intensity];

  // Single-paragraph targeted regeneration
  if (
    typeof request.paragraphIndex === 'number' &&
    blocks.length > 0 &&
    request.paragraphIndex >= 0 &&
    request.paragraphIndex < blocks.length
  ) {
    const targetBlock = blocks[request.paragraphIndex];
    const systemPrompt = buildSystemPrompt({
      mode: request.mode,
      customStyle: request.customStyle,
      intensity: request.intensity,
      targetLanguage: effectiveLanguage,
      preserveFormatting: request.preserveFormatting,
      variationIndex: 0,
    });

    const singleAnalysis = analyzeText(targetBlock.content);
    const userPrompt = buildSingleParagraphPrompt({
      block: targetBlock,
      analysis: singleAnalysis,
      contextBefore: request.contextBefore,
      contextAfter: request.contextAfter,
    });

    const completion = await completeTextWithConfiguredProvider({
      systemPrompt,
      userPrompt,
      temperature: clampTemperature(
        modeDef.temperature + intensityDef.tempOffset + 0.05
      ),
      modelTier: request.modelTier,
    });

    const cleanedContent =
      targetBlock.type === 'code'
        ? targetBlock.content
        : stripLeadingPrefixIfEchoed(completion.text, targetBlock);

    const updatedBlocks: ParagraphSegment[] = blocks.map((b) =>
      b.index === targetBlock.index
        ? {
            index: b.index,
            original: b.content,
            rewritten: cleanedContent,
            type: b.type,
            prefix: b.prefix,
          }
        : {
            index: b.index,
            original: b.content,
            rewritten: b.content,
            type: b.type,
            prefix: b.prefix,
          }
    );

    const rebuiltText = reconstructFormattedText(
      updatedBlocks.map((b) => ({
        type: b.type,
        prefix: b.prefix,
        content: b.rewritten,
      }))
    );

    const { outputAnalysis, quality } = runQualityAssurance({
      sourceAnalysis: singleAnalysis,
      outputText: cleanedContent,
      preserveFormatting: false,
    });

    return {
      variations: [
        {
          id: crypto.randomUUID(),
          index: 0,
          text: rebuiltText,
          paragraphs: updatedBlocks,
          analysis: outputAnalysis,
          quality,
        },
      ],
      inputAnalysis,
      detectedLanguage,
      effectiveLanguage,
      provider: {
        id: completion.providerId,
        model: completion.model,
      },
      chunksProcessed: 1,
      durationMs: Date.now() - startedAt,
    };
  }

  const editableBlocks = blocks.filter((b) => b.type !== 'code');
  const chunks = planDocumentChunks(editableBlocks);
  const variationIndices = Array.from(
    { length: request.variations },
    (_, idx) => idx
  );

  let totalChunksProcessed = 0;
  let lastProviderInfo = { id: 'gemini', model: '' };

  const variations: VariationResult[] = await Promise.all(
    variationIndices.map(async (variationIndex) => {
      const systemPrompt = buildSystemPrompt({
        mode: request.mode,
        customStyle: request.customStyle,
        intensity: request.intensity,
        targetLanguage: effectiveLanguage,
        preserveFormatting: request.preserveFormatting,
        variationIndex,
      });

      const temperature = clampTemperature(
        modeDef.temperature +
          intensityDef.tempOffset +
          variationIndex * 0.06
      );

      const rewrittenMap = new Map<number, string>();

      if (request.paragraphByParagraph && editableBlocks.length > 1) {
        for (let i = 0; i < editableBlocks.length; i++) {
          const block = editableBlocks[i];
          const prevBlock = i > 0 ? editableBlocks[i - 1] : undefined;
          const nextBlock =
            i < editableBlocks.length - 1 ? editableBlocks[i + 1] : undefined;

          const blockAnalysis = analyzeText(block.content);
          const userPrompt = buildSingleParagraphPrompt({
            block,
            analysis: blockAnalysis,
            contextBefore: prevBlock
              ? rewrittenMap.get(prevBlock.index) ?? prevBlock.content
              : undefined,
            contextAfter: nextBlock?.content,
          });

          const completion = await completeTextWithConfiguredProvider({
            systemPrompt,
            userPrompt,
            temperature,
            modelTier: request.modelTier,
          });
          lastProviderInfo = {
            id: completion.providerId,
            model: completion.model,
          };

          rewrittenMap.set(
            block.index,
            stripLeadingPrefixIfEchoed(completion.text, block)
          );
          if (variationIndex === 0) totalChunksProcessed += 1;
        }
      } else {
        for (const chunk of chunks) {
          const chunkText = chunk.blocks.map((b) => b.content).join('\n\n');
          const chunkAnalysis = analyzeText(chunkText);
          const userPrompt = buildStructuredChunkPrompt({
            blocks: chunk.blocks,
            analysis: chunkAnalysis,
            previousContext: chunk.previousContext,
            paragraphByParagraph: false,
          });

          const completion = await completeTextWithConfiguredProvider({
            systemPrompt,
            userPrompt,
            temperature,
            modelTier: request.modelTier,
          });
          lastProviderInfo = {
            id: completion.providerId,
            model: completion.model,
          };

          const parsed = parseTaggedBlocks(completion.text, chunk.blocks);
          if (parsed.size === chunk.blocks.length) {
            for (const block of chunk.blocks) {
              const value = parsed.get(block.index) ?? block.content;
              rewrittenMap.set(
                block.index,
                stripLeadingPrefixIfEchoed(value, block)
              );
            }
          } else {
            const fallbackParts = completion.text
              .replace(/\[\[\/?P\d+\]\]/g, '')
              .split(/\n{2,}/)
              .map((s) => s.trim())
              .filter(Boolean);

            chunk.blocks.forEach((block, idx) => {
              const tagged = parsed.get(block.index);
              const rawValue =
                tagged ??
                fallbackParts[idx] ??
                (chunk.blocks.length === 1 ? completion.text : block.content);
              rewrittenMap.set(
                block.index,
                stripLeadingPrefixIfEchoed(rawValue, block)
              );
            });
          }

          if (variationIndex === 0) totalChunksProcessed += 1;
        }
      }

      let paragraphSegments: ParagraphSegment[] = blocks.map((block) => {
        const rewrittenContent =
          block.type === 'code'
            ? block.content
            : rewrittenMap.get(block.index) ?? block.content;

        return {
          index: block.index,
          original: block.content,
          rewritten: rewrittenContent,
          type: block.type,
          prefix: block.prefix,
        };
      });

      const shouldEditorialPolish =
        request.editorialPolish ??
        (request.mode === 'news' || request.intensity === 'deep');

      // Pass 2: Senior Copy-Editor rhythm & anti-AI cadence polish across chunks
      if (shouldEditorialPolish && editableBlocks.length > 0) {
        try {
          const pass1EditableBlocks: ParsedBlock[] = paragraphSegments
            .filter((seg) => seg.type !== 'code')
            .map((seg) => ({
              index: seg.index,
              raw: seg.rewritten,
              content: seg.rewritten,
              type: seg.type,
              prefix: seg.prefix,
            }));

          const polishChunks = planDocumentChunks(pass1EditableBlocks);
          const polishedMap = new Map<number, string>();

          for (const pChunk of polishChunks) {
            const pText = pChunk.blocks.map((b) => b.content).join('\n\n');
            const draftAnalysis = analyzeText(pText);

            const polishCompletion = await completeTextWithConfiguredProvider({
              systemPrompt,
              userPrompt: buildEditorialPolishPrompt({
                blocks: pChunk.blocks,
                draftAnalysis,
                mode: request.mode,
                targetLanguage: effectiveLanguage,
              }),
              temperature: clampTemperature(temperature + 0.04),
              modelTier: request.modelTier,
            });

            const parsedPolished = parseTaggedBlocks(
              polishCompletion.text,
              pChunk.blocks
            );

            for (const block of pChunk.blocks) {
              const polishedVal = parsedPolished.get(block.index);
              if (polishedVal) {
                polishedMap.set(
                  block.index,
                  stripLeadingPrefixIfEchoed(polishedVal, block)
                );
              }
            }
          }

          if (polishedMap.size > 0) {
            paragraphSegments = paragraphSegments.map((seg) => ({
              ...seg,
              rewritten:
                seg.type === 'code'
                  ? seg.rewritten
                  : polishedMap.get(seg.index) ?? seg.rewritten,
            }));
          }
        } catch {
          // Non-fatal: keep Pass 1 output if polish pass fails transiently
        }
      }

      let fullOutputText = request.preserveFormatting
        ? reconstructFormattedText(
            paragraphSegments.map((seg) => ({
              type: seg.type,
              prefix: seg.prefix,
              content: seg.rewritten,
            }))
          )
        : paragraphSegments.map((seg) => seg.rewritten).join('\n\n');

      let qaResult = runQualityAssurance({
        sourceAnalysis: inputAnalysis,
        outputText: fullOutputText,
        preserveFormatting: request.preserveFormatting,
      });

      const hasCriticalAnchorDrop =
        qaResult.quality.missingNumbers.length > 0 ||
        qaResult.quality.missingCitations.length > 0 ||
        qaResult.quality.missingUrls.length > 0;

      if (hasCriticalAnchorDrop && editableBlocks.length > 0) {
        try {
          const repairCompletion = await completeTextWithConfiguredProvider({
            systemPrompt,
            userPrompt: buildRepairPrompt({
              original: request.text,
              draft: fullOutputText,
              missingNumbers: qaResult.quality.missingNumbers,
              missingCitations: qaResult.quality.missingCitations,
              missingUrls: qaResult.quality.missingUrls,
              targetLanguage: effectiveLanguage,
            }),
            temperature: clampTemperature(temperature - 0.15),
            modelTier: request.modelTier,
          });

          const repairedText = repairCompletion.text
            .replace(/\[\[\/?P\d+\]\]/g, '')
            .trim();

          if (repairedText.length > 0) {
            fullOutputText = repairedText;
            qaResult = runQualityAssurance({
              sourceAnalysis: inputAnalysis,
              outputText: fullOutputText,
              preserveFormatting: request.preserveFormatting,
            });
          }
        } catch {
          // Keep draft with transparent QA warnings
        }
      }

      return {
        id: crypto.randomUUID(),
        index: variationIndex,
        text: fullOutputText,
        paragraphs: paragraphSegments,
        analysis: qaResult.outputAnalysis,
        quality: qaResult.quality,
      };
    })
  );

  return {
    variations,
    inputAnalysis,
    detectedLanguage,
    effectiveLanguage,
    provider: lastProviderInfo,
    chunksProcessed: Math.max(1, totalChunksProcessed),
    durationMs: Date.now() - startedAt,
  };
}
