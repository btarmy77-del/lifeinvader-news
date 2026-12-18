import { Router } from 'express';
import { z } from 'zod';
import {
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import {
  createArticleRecord,
  deleteArticleRecord,
  duplicateArticleRecord,
  getArticleById,
  getDashboardStats,
  listArticles,
  restoreArticlesBatch,
  updateArticleRecord,
} from '../services/articleService.js';
import {
  AIConfigurationError,
  assistArticleEdit,
  generateArticleFromImages,
  generateRadioSummaryFromArticle,
} from '../services/aiService.js';
import { getMediaBuffer } from '../services/storageService.js';
import { getPublicSettings } from '../services/settingsService.js';
import {
  normalizeCategory,
  validateArticle,
  validateRadioSummary,
} from '../../shared/validation.js';
import { logActivity } from '../db/index.js';
import type { WritingTone } from '../../shared/types.js';

export const articlesRouter = Router();

articlesRouter.get('/dashboard', requireAuth, async (_req, res) => {
  try {
    const stats = await getDashboardStats();
    res.json(stats);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load dashboard.',
    });
  }
});

articlesRouter.get('/', requireAuth, async (req, res) => {
  try {
    const articles = await listArticles({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      category:
        typeof req.query.category === 'string' ? req.query.category : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      date: typeof req.query.date === 'string' ? req.query.date : undefined,
      sort:
        req.query.sort === 'oldest' || req.query.sort === 'alphabetical'
          ? req.query.sort
          : 'newest',
    });
    res.json({ articles });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to fetch articles.',
    });
  }
});

const generateBatchSchema = z.object({
  items: z
    .array(
      z.object({
        mediaIds: z.array(z.string().min(1)).min(1),
        subjectHint: z.string().max(300).optional(),
        isExplicitGroup: z.boolean().optional(),
      })
    )
    .min(1)
    .max(50),
});

articlesRouter.post(
  '/generate',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = generateBatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid generation request payload.' });
        return;
      }

      const results: Array<{
        ok: boolean;
        mediaIds: string[];
        article?: Awaited<ReturnType<typeof createArticleRecord>>;
        error?: string;
        needsConfiguration?: boolean;
      }> = [];

      // Process every item independently (ONE IMAGE = ONE SEPARATE ARTICLE)
      for (const item of parsed.data.items) {
        try {
          const mediaItems = await Promise.all(
            item.mediaIds.map((id) => getMediaBuffer(id))
          );
          const validMedia = mediaItems.filter(
            (m): m is NonNullable<typeof m> => m !== null
          );
          if (validMedia.length === 0) {
            results.push({
              ok: false,
              mediaIds: item.mediaIds,
              error: 'Uploaded image could not be found in storage.',
            });
            continue;
          }

          const generated = await generateArticleFromImages({
            images: validMedia.map((m) => ({
              buffer: m.buffer,
              mimeType: m.mimeType,
            })),
            subjectHint: item.subjectHint,
            isExplicitGroup: item.isExplicitGroup,
          });

          const primary = validMedia[0].asset;
          const article = await createArticleRecord({
            headline: generated.headline,
            subjectName: generated.subjectName,
            category: generated.category,
            paragraphs: generated.paragraphs,
            reporterName: generated.reporterName,
            status: 'draft',
            imageId: primary.id,
            imageUrl: primary.url,
            thumbnailUrl: primary.thumbnailUrl,
            galleryImageUrls: validMedia.slice(1).map((m) => m.asset.url),
            identificationWarning: generated.identificationWarning,
            identificationConfidence: generated.identificationConfidence,
            aiAnalysisNotes: generated.aiAnalysisNotes,
            radioHeadline: generated.radioHeadline,
            radioSummaryBody: generated.radioSummaryBody,
            createdBy: req.user?.sub || null,
            actorName: req.user?.name || generated.reporterName,
          });

          results.push({
            ok: true,
            mediaIds: item.mediaIds,
            article,
          });
        } catch (itemErr) {
          if (itemErr instanceof AIConfigurationError) {
            res.status(400).json({
              error: itemErr.message,
              needsConfiguration: true,
            });
            return;
          }
          results.push({
            ok: false,
            mediaIds: item.mediaIds,
            error:
              itemErr instanceof Error
                ? itemErr.message
                : 'Article generation failed for this image.',
          });
        }
      }

      res.status(201).json({ results });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Batch generation failed.',
      });
    }
  }
);

articlesRouter.post(
  '/manual',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const settings = await getPublicSettings();
      const body = req.body as {
        mediaId?: string;
        subjectName?: string;
        headline?: string;
        category?: string;
        paragraphs?: string[];
        radioHeadline?: string;
        radioSummaryBody?: string;
        radioLink?: string;
      };

      let imageId: string | null = null;
      let imageUrl: string | null = null;
      let thumbnailUrl: string | null = null;

      if (body.mediaId) {
        const media = await getMediaBuffer(body.mediaId);
        if (media) {
          imageId = media.asset.id;
          imageUrl = media.asset.url;
          thumbnailUrl = media.asset.thumbnailUrl;
        }
      }

      const headline =
        body.headline?.trim() || 'Untitled Los Santos News Report';
      const subjectName = body.subjectName?.trim() || 'Pending Subject';
      const defaultParagraphs = [
        'Citizens and commuters across Los Santos took note of developments around the featured location today, where local operations and street-level activity remained visible throughout the afternoon.',
        'Observers at the scene noted clear signage and steady access along the surrounding thoroughfare, drawing attention from nearby residents and passing motorists.',
        'Further details regarding scheduled hours, community involvement, and upcoming initiatives remain limited to what can currently be confirmed on site by LifeInvader reporters.',
        'LifeInvader News will continue following developments in the district and provide verified updates as additional information becomes publicly available.',
      ];

      const article = await createArticleRecord({
        headline,
        subjectName,
        category: normalizeCategory(body.category || 'General News'),
        paragraphs:
          Array.isArray(body.paragraphs) && body.paragraphs.length === 4
            ? body.paragraphs
            : defaultParagraphs,
        reporterName: settings.defaultReporter,
        status: 'draft',
        imageId,
        imageUrl,
        thumbnailUrl,
        identificationWarning:
          'Created manually. Verify subject details and edit all four paragraphs before publishing.',
        identificationConfidence: 'manual',
        radioHeadline: body.radioHeadline?.trim() || headline,
        radioSummaryBody:
          body.radioSummaryBody?.trim() ||
          'LifeInvader reporters observed local activity at the featured Los Santos location today, with verified community updates expected as further details are confirmed.',
        radioLink: body.radioLink?.trim() || '',
        createdBy: req.user?.sub || null,
        actorName: req.user?.name || settings.defaultReporter,
      });

      res.status(201).json({ article });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to create article.',
      });
    }
  }
);

articlesRouter.get('/:id', requireAuth, async (req, res) => {
  const article = await getArticleById(String(req.params.id));
  if (!article) {
    res.status(404).json({ error: 'Article not found.' });
    return;
  }
  res.json({ article });
});

articlesRouter.put('/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const id = String(req.params.id);
    const existing = await getArticleById(id);
    if (!existing) {
      res.status(404).json({ error: 'Article not found.' });
      return;
    }

    const settings = await getPublicSettings();
    const patch = req.body as Partial<{
      headline: string;
      subjectName: string;
      category: ReturnType<typeof normalizeCategory>;
      paragraphs: string[];
      reporterName: string;
      status: 'draft' | 'published' | 'archived';
      imageId: string | null;
      imageUrl: string | null;
      thumbnailUrl: string | null;
      identificationWarning: string | null;
      identificationConfidence: 'high' | 'medium' | 'low' | 'manual';
      radioHeadline: string;
      radioSummaryBody: string;
      radioLink: string;
    }>;

    const nextHeadline = patch.headline ?? existing.headline;
    const nextParagraphs = patch.paragraphs ?? existing.paragraphs;
    const nextReporter = patch.reporterName ?? existing.reporterName;
    const nextRadioHeadline = patch.radioHeadline ?? existing.radioHeadline;
    const nextRadioBody = patch.radioSummaryBody ?? existing.radioSummaryBody;

    const articleValidation = validateArticle({
      headline: nextHeadline,
      paragraphs: nextParagraphs,
      reporterName: nextReporter,
      minChars: settings.minCharacters,
      maxChars: settings.maxCharacters,
      requiredParagraphs: settings.requiredParagraphs,
    });

    const radioValidation = validateRadioSummary({
      headline: nextRadioHeadline,
      summaryBody: nextRadioBody,
      reporterName: nextReporter,
      introTemplate: settings.radioIntroTemplate,
      creditTemplate: settings.radioCreditTemplate,
      closingTemplate: settings.radioClosingTemplate,
      minWords: settings.radioMinWords,
      maxWords: settings.radioMaxWords,
    });

    if (patch.status === 'published' && (!articleValidation.isValid || !radioValidation.isValid)) {
      res.status(400).json({
        error: 'Cannot publish an article with validation errors.',
        validationErrors: [
          ...articleValidation.errors,
          ...radioValidation.errors,
        ],
      });
      return;
    }

    const updated = await updateArticleRecord(
      id,
      patch,
      req.user?.name || existing.reporterName
    );

    res.json({
      article: updated,
      validation: articleValidation,
      radioValidation,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to update article.',
    });
  }
});

articlesRouter.post(
  '/:id/regenerate',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const existing = await getArticleById(id);
      if (!existing) {
        res.status(404).json({ error: 'Article not found.' });
        return;
      }
      if (!existing.imageId) {
        res.status(400).json({
          error: 'This article has no attached image to re-analyze.',
        });
        return;
      }

      const media = await getMediaBuffer(existing.imageId);
      if (!media) {
        res.status(404).json({ error: 'Attached image not found in storage.' });
        return;
      }

      const subjectHint =
        typeof req.body?.subjectHint === 'string'
          ? req.body.subjectHint
          : existing.subjectName;

      const generated = await generateArticleFromImages({
        images: [{ buffer: media.buffer, mimeType: media.mimeType }],
        subjectHint,
      });

      const updated = await updateArticleRecord(
        id,
        {
          headline: generated.headline,
          subjectName: generated.subjectName,
          category: generated.category,
          paragraphs: generated.paragraphs,
          reporterName: generated.reporterName,
          identificationWarning: generated.identificationWarning,
          identificationConfidence: generated.identificationConfidence,
          aiAnalysisNotes: generated.aiAnalysisNotes,
          radioHeadline: generated.radioHeadline,
          radioSummaryBody: generated.radioSummaryBody,
        },
        req.user?.name || existing.reporterName
      );

      await logActivity({
        action: 'ARTICLE_REGENERATED',
        entityType: 'ai',
        entityId: id,
        summary: `Regenerated ${existing.articleNumber} from screenshot`,
        actorName: req.user?.name || 'Reporter',
      });

      res.json({ article: updated });
    } catch (err) {
      const status = err instanceof AIConfigurationError ? 400 : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Regeneration failed.',
        needsConfiguration: err instanceof AIConfigurationError,
      });
    }
  }
);

articlesRouter.post(
  '/:id/ai-assist',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const existing = await getArticleById(id);
      if (!existing) {
        res.status(404).json({ error: 'Article not found.' });
        return;
      }

      const body = req.body as {
        action:
          | 'improve_grammar'
          | 'rewrite_naturally'
          | 'shorten'
          | 'expand'
          | 'change_tone'
          | 'regenerate_paragraph';
        tone?: WritingTone;
        paragraphIndex?: number;
        headline?: string;
        paragraphs?: string[];
        subjectName?: string;
      };

      const media = existing.imageId
        ? await getMediaBuffer(existing.imageId)
        : null;

      const result = await assistArticleEdit({
        action: body.action,
        headline: body.headline ?? existing.headline,
        subjectName: body.subjectName ?? existing.subjectName,
        paragraphs: body.paragraphs ?? existing.paragraphs,
        reporterName: existing.reporterName,
        tone: body.tone,
        paragraphIndex: body.paragraphIndex,
        image: media
          ? { buffer: media.buffer, mimeType: media.mimeType }
          : null,
      });

      const updated = await updateArticleRecord(
        id,
        {
          headline: result.headline,
          paragraphs: result.paragraphs,
        },
        req.user?.name || existing.reporterName
      );

      await logActivity({
        action: `AI_${body.action.toUpperCase()}`,
        entityType: 'ai',
        entityId: id,
        summary: `Applied AI edit (${body.action}) to ${existing.articleNumber}`,
        actorName: req.user?.name || 'Reporter',
      });

      res.json({ article: updated });
    } catch (err) {
      const status = err instanceof AIConfigurationError ? 400 : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : 'AI assist failed.',
        needsConfiguration: err instanceof AIConfigurationError,
      });
    }
  }
);

articlesRouter.post(
  '/:id/regenerate-radio',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const existing = await getArticleById(id);
      if (!existing) {
        res.status(404).json({ error: 'Article not found.' });
        return;
      }

      const generated = await generateRadioSummaryFromArticle({
        headline: existing.headline,
        paragraphs: existing.paragraphs,
        reporterName: existing.reporterName,
      });

      // Strictly only update radio fields; never modify full article
      const updated = await updateArticleRecord(
        id,
        {
          radioHeadline: generated.radioHeadline,
          radioSummaryBody: generated.radioSummaryBody,
        },
        req.user?.name || existing.reporterName
      );

      await logActivity({
        action: 'RADIO_REGENERATED',
        entityType: 'ai',
        entityId: id,
        summary: `Regenerated radio summary for ${existing.articleNumber}`,
        actorName: req.user?.name || 'Reporter',
      });

      res.json({ article: updated });
    } catch (err) {
      const status = err instanceof AIConfigurationError ? 400 : 500;
      res.status(status).json({
        error:
          err instanceof Error ? err.message : 'Radio regeneration failed.',
        needsConfiguration: err instanceof AIConfigurationError,
      });
    }
  }
);

articlesRouter.post(
  '/:id/duplicate',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const copy = await duplicateArticleRecord(
        String(req.params.id),
        req.user?.sub || null,
        req.user?.name || 'Reporter'
      );
      if (!copy) {
        res.status(404).json({ error: 'Article not found.' });
        return;
      }
      res.status(201).json({ article: copy });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Duplicate failed.',
      });
    }
  }
);

articlesRouter.delete(
  '/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const deleted = await deleteArticleRecord(
        String(req.params.id),
        req.user?.name || 'Reporter'
      );
      if (!deleted) {
        res.status(404).json({ error: 'Article not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Delete failed.',
      });
    }
  }
);

articlesRouter.post(
  '/restore',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const items = Array.isArray(req.body?.articles)
        ? req.body.articles
        : [];
      if (items.length === 0) {
        res.json({ articles: await listArticles({ sort: 'newest' }) });
        return;
      }
      const articles = await restoreArticlesBatch(
        items,
        req.user?.sub || null,
        req.user?.name || 'Reporter'
      );
      res.json({ articles });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Restore failed.',
      });
    }
  }
);
