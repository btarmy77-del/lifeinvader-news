import { Router } from 'express';
import { z } from 'zod';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import {
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { runHumanizerPipeline } from '../services/humanizerService.js';
import { AIConfigurationError } from '../services/aiService.js';
import {
  getArticleById,
  updateArticleRecord,
} from '../services/articleService.js';
import { getPublicSettings } from '../services/settingsService.js';
import { envConfig } from '../config.js';
import { parseFormattingBlocks } from '../../shared/humanizer/analyzer.js';
import { splitParagraphs, validateArticle } from '../../shared/validation.js';
import { logActivity } from '../db/index.js';

export const humanizerRouter = Router();

humanizerRouter.get('/status', requireAuth, (_req, res) => {
  res.json({ aiEnabled: envConfig.humanizerAiEnabled });
});

const humanizeRunSchema = z.object({
  text: z.string().min(1).max(25_000),
  mode: z.enum([
    'news',
    'casual',
    'academic',
    'professional',
    'conversational',
    'simple',
    'creative',
    'custom',
  ]),
  customStyle: z.string().max(600).optional(),
  intensity: z.enum(['light', 'balanced', 'deep']),
  editorialPolish: z.boolean().optional(),
  modelTier: z.enum(['default', 'pro', 'fast']).optional(),
  preserveFormatting: z.boolean().default(true),
  paragraphByParagraph: z.boolean().default(false),
  variations: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
  targetLanguage: z.string().max(60).optional(),
  paragraphIndex: z.number().int().min(0).optional(),
  contextBefore: z.string().optional(),
  contextAfter: z.string().optional(),
});

humanizerRouter.post(
  '/run',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!envConfig.humanizerAiEnabled) {
        res.status(403).json({
          error:
            'AI Humanizer is stopped to prevent API token usage. Offline analyzer & diff tools remain active with zero tokens.',
          humanizerDisabled: true,
        });
        return;
      }
      const parsed = humanizeRunSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid humanizer payload.',
        });
        return;
      }

      const result = await runHumanizerPipeline(parsed.data);

      await logActivity({
        action: 'TEXT_HUMANIZED',
        entityType: 'ai',
        summary: `Humanized ${result.inputAnalysis.wordCount} words (${parsed.data.mode}/${parsed.data.intensity})`,
        actorName: req.user?.name || 'Reporter',
      });

      res.json(result);
    } catch (err) {
      const isConfig = err instanceof AIConfigurationError;
      res.status(isConfig ? 400 : 500).json({
        error: err instanceof Error ? err.message : 'Humanization failed.',
        needsConfiguration: isConfig,
      });
    }
  }
);

const humanizeArticleSchema = z.object({
  mode: z
    .enum([
      'news',
      'casual',
      'academic',
      'professional',
      'conversational',
      'simple',
      'creative',
      'custom',
    ])
    .default('news'),
  customStyle: z.string().max(600).optional(),
  intensity: z.enum(['light', 'balanced', 'deep']).default('balanced'),
  editorialPolish: z.boolean().optional(),
  paragraphs: z.array(z.string()).optional(),
});

humanizerRouter.post(
  '/article/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!envConfig.humanizerAiEnabled) {
        res.status(403).json({
          error:
            'AI Humanizer is stopped to prevent API token usage.',
          humanizerDisabled: true,
        });
        return;
      }
      const id = String(req.params.id);
      const article = await getArticleById(id);
      if (!article) {
        res.status(404).json({ error: 'Article not found.' });
        return;
      }

      const parsed = humanizeArticleSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid humanizer options.' });
        return;
      }

      const settings = await getPublicSettings();
      const sourceParagraphs =
        parsed.data.paragraphs && parsed.data.paragraphs.length > 0
          ? parsed.data.paragraphs
          : article.paragraphs;

      const joinedText = sourceParagraphs
        .map((p) => p.trim())
        .filter(Boolean)
        .join('\n\n');

      const result = await runHumanizerPipeline({
        text: joinedText,
        mode: parsed.data.mode,
        customStyle:
          parsed.data.mode === 'custom'
            ? parsed.data.customStyle
            : `LifeInvader News editorial voice. Keep strictly ${settings.requiredParagraphs} paragraphs and total length between ${settings.minCharacters} and ${settings.maxCharacters} characters.`,
        intensity: parsed.data.intensity,
        editorialPolish: parsed.data.editorialPolish ?? true,
        preserveFormatting: true,
        paragraphByParagraph: true,
        variations: 1,
        targetLanguage: 'English',
      });

      const variation = result.variations[0];
      const nextParagraphs = splitParagraphs(variation.text);

      const updated = await updateArticleRecord(
        id,
        {
          paragraphs:
            nextParagraphs.length === settings.requiredParagraphs
              ? nextParagraphs
              : variation.paragraphs
                  .map((p) => p.rewritten.trim())
                  .filter(Boolean)
                  .slice(0, settings.requiredParagraphs),
        },
        req.user?.name || article.reporterName
      );

      const finalParagraphs = updated?.paragraphs || nextParagraphs;
      const validation = validateArticle({
        headline: article.headline,
        paragraphs: finalParagraphs,
        reporterName: article.reporterName,
        minChars: settings.minCharacters,
        maxChars: settings.maxCharacters,
        requiredParagraphs: settings.requiredParagraphs,
      });

      await logActivity({
        action: 'ARTICLE_HUMANIZED',
        entityType: 'article',
        entityId: id,
        summary: `Applied Advanced AI Humanizer (${parsed.data.mode}/${parsed.data.intensity}) to ${article.articleNumber}`,
        actorName: req.user?.name || 'Reporter',
      });

      res.json({
        article: updated,
        variation,
        inputAnalysis: result.inputAnalysis,
        validation,
        durationMs: result.durationMs,
      });
    } catch (err) {
      const isConfig = err instanceof AIConfigurationError;
      res.status(isConfig ? 400 : 500).json({
        error:
          err instanceof Error ? err.message : 'Article humanization failed.',
        needsConfiguration: isConfig,
      });
    }
  }
);

function mapHeadingLevel(prefix: string) {
  const hashes = (prefix.match(/#/g) ?? []).length;
  if (hashes === 1) return HeadingLevel.HEADING_1;
  if (hashes === 2) return HeadingLevel.HEADING_2;
  return HeadingLevel.HEADING_3;
}

humanizerRouter.post('/export/docx', requireAuth, async (req, res) => {
  try {
    const schema = z.object({
      text: z.string().min(1).max(30_000),
      title: z.string().max(160).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid DOCX export payload.' });
      return;
    }

    const blocks = parseFormattingBlocks(parsed.data.text);
    const paragraphs: Paragraph[] = [];

    if (parsed.data.title?.trim()) {
      paragraphs.push(
        new Paragraph({
          text: parsed.data.title.trim(),
          heading: HeadingLevel.TITLE,
          spacing: { after: 240 },
        })
      );
    }

    for (const block of blocks) {
      if (block.type === 'heading') {
        paragraphs.push(
          new Paragraph({
            text: block.content,
            heading: mapHeadingLevel(block.prefix),
            spacing: { before: 200, after: 120 },
          })
        );
      } else if (block.type === 'list-item') {
        const isNumbered = /^\s*\d+\./.test(block.prefix);
        paragraphs.push(
          new Paragraph({
            children: [
              new TextRun({
                text: isNumbered
                  ? `${block.prefix.trim()} ${block.content}`
                  : block.content,
                size: 22,
                font: 'Calibri',
              }),
            ],
            bullet: isNumbered ? undefined : { level: 0 },
            spacing: { after: 100 },
          })
        );
      } else if (block.type === 'blockquote') {
        paragraphs.push(
          new Paragraph({
            children: [
              new TextRun({
                text: block.content,
                italics: true,
                size: 22,
                color: '4B5563',
                font: 'Calibri',
              }),
            ],
            indent: { left: 720 },
            spacing: { before: 120, after: 160 },
          })
        );
      } else {
        paragraphs.push(
          new Paragraph({
            children: [
              new TextRun({
                text: block.content,
                size: 22,
                font: 'Calibri',
              }),
            ],
            spacing: { after: 180, line: 276 },
          })
        );
      }
    }

    const doc = new Document({
      sections: [{ properties: {}, children: paragraphs }],
    });
    const buffer = await Packer.toBuffer(doc);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="humanized-output.docx"'
    );
    res.send(buffer);
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error ? err.message : 'Failed to generate DOCX file.',
    });
  }
});
