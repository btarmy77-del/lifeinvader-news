import crypto from 'node:crypto';
import { db, logActivity } from '../db/index.js';
import type {
  ActivityLog,
  Article,
  ArticleCategory,
  ArticleStatus,
  DashboardStats,
} from '../../shared/types.js';
import {
  DEFAULT_REPORTER,
  countWords,
  normalizeCategory,
  validateArticle,
} from '../../shared/validation.js';
import { getPublicSettings } from './settingsService.js';
import { processAndStoreImage } from './storageService.js';

interface ArticleRow {
  id: string;
  article_number: string;
  headline: string;
  subject_name: string;
  category: string;
  paragraphs_json: string;
  reporter_name: string;
  status: ArticleStatus;
  image_id: string | null;
  image_url: string | null;
  thumbnail_url: string | null;
  gallery_image_urls_json: string;
  identification_warning: string | null;
  identification_confidence: 'high' | 'medium' | 'low' | 'manual';
  ai_analysis_notes: string | null;
  radio_headline: string;
  radio_summary_body: string;
  radio_link: string;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  created_by: string | null;
}

function mapRow(row: ArticleRow): Article {
  let paragraphs: string[] = ['', '', '', ''];
  try {
    const parsed = JSON.parse(row.paragraphs_json);
    if (Array.isArray(parsed)) paragraphs = parsed.map(String);
  } catch {
    // ignore
  }
  while (paragraphs.length < 4) paragraphs.push('');

  let galleryImageUrls: string[] = [];
  try {
    const parsed = JSON.parse(row.gallery_image_urls_json || '[]');
    if (Array.isArray(parsed)) galleryImageUrls = parsed.map(String);
  } catch {
    // ignore
  }

  return {
    id: row.id,
    articleNumber: row.article_number,
    headline: row.headline,
    subjectName: row.subject_name,
    category: normalizeCategory(row.category),
    paragraphs,
    reporterName: row.reporter_name || DEFAULT_REPORTER,
    status: row.status,
    imageId: row.image_id,
    imageUrl: row.image_url,
    thumbnailUrl: row.thumbnail_url,
    galleryImageUrls,
    identificationWarning: row.identification_warning,
    identificationConfidence: row.identification_confidence || 'high',
    aiAnalysisNotes: row.ai_analysis_notes,
    radioHeadline: row.radio_headline,
    radioSummaryBody: row.radio_summary_body,
    radioLink: row.radio_link || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    createdBy: row.created_by,
  };
}

export async function createArticleRecord(input: {
  headline: string;
  subjectName: string;
  category: ArticleCategory;
  paragraphs: string[];
  reporterName: string;
  status?: ArticleStatus;
  imageId?: string | null;
  imageUrl?: string | null;
  thumbnailUrl?: string | null;
  galleryImageUrls?: string[];
  identificationWarning?: string | null;
  identificationConfidence?: 'high' | 'medium' | 'low' | 'manual';
  aiAnalysisNotes?: string | null;
  radioHeadline: string;
  radioSummaryBody: string;
  radioLink?: string;
  createdBy: string | null;
  actorName: string;
}): Promise<Article> {
  const id = crypto.randomUUID();
  const articleNumber = await db.nextArticleNumber();
  const now = new Date().toISOString();
  const status: ArticleStatus = input.status || 'draft';
  const publishedAt = status === 'published' ? now : null;

  await db.run(
    `INSERT INTO articles (
      id, article_number, headline, subject_name, category, paragraphs_json,
      reporter_name, status, image_id, image_url, thumbnail_url,
      gallery_image_urls_json, identification_warning, identification_confidence,
      ai_analysis_notes, radio_headline, radio_summary_body, radio_link,
      created_at, updated_at, published_at, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      articleNumber,
      input.headline.trim(),
      input.subjectName.trim(),
      normalizeCategory(input.category),
      JSON.stringify(input.paragraphs.map((p) => p.trim())),
      input.reporterName.trim() || DEFAULT_REPORTER,
      status,
      input.imageId ?? null,
      input.imageUrl ?? null,
      input.thumbnailUrl ?? null,
      JSON.stringify(input.galleryImageUrls || []),
      input.identificationWarning ?? null,
      input.identificationConfidence || 'high',
      input.aiAnalysisNotes ?? null,
      input.radioHeadline.trim(),
      input.radioSummaryBody.trim(),
      (input.radioLink || '').trim(),
      now,
      now,
      publishedAt,
      input.createdBy,
    ]
  );

  await logActivity({
    action: 'ARTICLE_CREATED',
    entityType: 'article',
    entityId: id,
    summary: `Created ${articleNumber}: "${input.headline.trim()}"`,
    actorName: input.actorName,
  });

  const created = await getArticleById(id);
  if (!created) throw new Error('Failed to load newly created article.');
  return created;
}

export async function getArticleById(id: string): Promise<Article | null> {
  const row = await db.get<ArticleRow>('SELECT * FROM articles WHERE id = ?', [
    id,
  ]);
  return row ? mapRow(row) : null;
}

export async function listArticles(filters?: {
  search?: string;
  category?: string;
  status?: string;
  sort?: 'newest' | 'oldest' | 'alphabetical';
  date?: string;
}): Promise<Article[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters?.category && filters.category !== 'All') {
    conditions.push('category = ?');
    params.push(filters.category);
  }
  if (filters?.status && filters.status !== 'all') {
    conditions.push('status = ?');
    params.push(filters.status);
  }
  if (filters?.date) {
    conditions.push('created_at LIKE ?');
    params.push(`${filters.date}%`);
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    conditions.push(
      '(LOWER(headline) LIKE ? OR LOWER(subject_name) LIKE ? OR LOWER(article_number) LIKE ? OR LOWER(category) LIKE ? OR LOWER(created_at) LIKE ?)'
    );
    params.push(q, q, q, q, q);
  }

  let orderBy = 'created_at DESC';
  if (filters?.sort === 'oldest') orderBy = 'created_at ASC';
  if (filters?.sort === 'alphabetical') orderBy = 'LOWER(headline) ASC';

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = await db.all<ArticleRow>(
    `SELECT * FROM articles ${whereClause} ORDER BY ${orderBy}`,
    params
  );
  return rows.map(mapRow);
}

export async function updateArticleRecord(
  id: string,
  patch: Partial<{
    headline: string;
    subjectName: string;
    category: ArticleCategory;
    paragraphs: string[];
    reporterName: string;
    status: ArticleStatus;
    imageId: string | null;
    imageUrl: string | null;
    thumbnailUrl: string | null;
    galleryImageUrls: string[];
    identificationWarning: string | null;
    identificationConfidence: 'high' | 'medium' | 'low' | 'manual';
    aiAnalysisNotes: string | null;
    radioHeadline: string;
    radioSummaryBody: string;
    radioLink: string;
  }>,
  actorName: string
): Promise<Article | null> {
  const existing = await getArticleById(id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextStatus = patch.status ?? existing.status;
  const publishedAt =
    nextStatus === 'published'
      ? existing.publishedAt || now
      : nextStatus === 'draft'
      ? null
      : existing.publishedAt;

  await db.run(
    `UPDATE articles SET
      headline = ?,
      subject_name = ?,
      category = ?,
      paragraphs_json = ?,
      reporter_name = ?,
      status = ?,
      image_id = ?,
      image_url = ?,
      thumbnail_url = ?,
      gallery_image_urls_json = ?,
      identification_warning = ?,
      identification_confidence = ?,
      ai_analysis_notes = ?,
      radio_headline = ?,
      radio_summary_body = ?,
      radio_link = ?,
      updated_at = ?,
      published_at = ?
     WHERE id = ?`,
    [
      (patch.headline ?? existing.headline).trim(),
      (patch.subjectName ?? existing.subjectName).trim(),
      normalizeCategory(patch.category ?? existing.category),
      JSON.stringify(
        (patch.paragraphs ?? existing.paragraphs).map((p) => p.trim())
      ),
      (patch.reporterName ?? existing.reporterName).trim() || DEFAULT_REPORTER,
      nextStatus,
      patch.imageId !== undefined ? patch.imageId : existing.imageId,
      patch.imageUrl !== undefined ? patch.imageUrl : existing.imageUrl,
      patch.thumbnailUrl !== undefined
        ? patch.thumbnailUrl
        : existing.thumbnailUrl,
      JSON.stringify(patch.galleryImageUrls ?? existing.galleryImageUrls),
      patch.identificationWarning !== undefined
        ? patch.identificationWarning
        : existing.identificationWarning,
      patch.identificationConfidence ?? existing.identificationConfidence,
      patch.aiAnalysisNotes !== undefined
        ? patch.aiAnalysisNotes
        : existing.aiAnalysisNotes,
      (patch.radioHeadline ?? existing.radioHeadline).trim(),
      (patch.radioSummaryBody ?? existing.radioSummaryBody).trim(),
      (patch.radioLink ?? existing.radioLink ?? '').trim(),
      now,
      publishedAt,
      id,
    ]
  );

  if (patch.status && patch.status !== existing.status) {
    await logActivity({
      action: `STATUS_${patch.status.toUpperCase()}`,
      entityType: 'article',
      entityId: id,
      summary: `Marked ${existing.articleNumber} as ${patch.status}`,
      actorName,
    });
  }

  return getArticleById(id);
}

export async function duplicateArticleRecord(
  id: string,
  createdBy: string | null,
  actorName: string
): Promise<Article | null> {
  const existing = await getArticleById(id);
  if (!existing) return null;
  return createArticleRecord({
    headline: `${existing.headline} (Copy)`,
    subjectName: existing.subjectName,
    category: existing.category,
    paragraphs: [...existing.paragraphs],
    reporterName: existing.reporterName,
    status: 'draft',
    imageId: existing.imageId,
    imageUrl: existing.imageUrl,
    thumbnailUrl: existing.thumbnailUrl,
    galleryImageUrls: existing.galleryImageUrls,
    identificationWarning: existing.identificationWarning,
    identificationConfidence: existing.identificationConfidence,
    aiAnalysisNotes: existing.aiAnalysisNotes,
    radioHeadline: `${existing.radioHeadline} (Copy)`,
    radioSummaryBody: existing.radioSummaryBody,
    radioLink: existing.radioLink,
    createdBy,
    actorName,
  });
}

export async function deleteArticleRecord(
  id: string,
  actorName: string
): Promise<boolean> {
  const existing = await getArticleById(id);
  if (!existing) return false;
  await db.run('DELETE FROM articles WHERE id = ?', [id]);
  await logActivity({
    action: 'ARTICLE_DELETED',
    entityType: 'article',
    entityId: id,
    summary: `Deleted ${existing.articleNumber}: "${existing.headline}" (number retired)`,
    actorName,
  });
  return true;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const articles = await listArticles({ sort: 'newest' });
  const settings = await getPublicSettings();
  const mediaCountRow = await db.get<{ count: number | string }>(
    'SELECT COUNT(*) as count FROM media_assets'
  );
  const activityRows = await db.all<{
    id: string;
    action: string;
    entity_type: ActivityLog['entityType'];
    entity_id: string | null;
    summary: string;
    actor_name: string;
    created_at: string;
  }>('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 12');

  const now = new Date();
  const monthPrefix = `${now.getUTCFullYear()}-${String(
    now.getUTCMonth() + 1
  ).padStart(2, '0')}`;

  const categoryMap = new Map<string, number>();
  let totalChars = 0;
  let totalRadioWords = 0;
  let compliantCount = 0;

  for (const art of articles) {
    categoryMap.set(art.category, (categoryMap.get(art.category) || 0) + 1);
    const val = validateArticle({
      headline: art.headline,
      paragraphs: art.paragraphs,
      reporterName: art.reporterName,
      minChars: settings.minCharacters,
      maxChars: settings.maxCharacters,
      requiredParagraphs: settings.requiredParagraphs,
    });
    totalChars += val.characterCount;
    if (val.isValid) compliantCount++;

    totalRadioWords += countWords(art.radioSummaryBody);
  }

  return {
    totalArticles: articles.length,
    totalDrafts: articles.filter((a) => a.status === 'draft').length,
    publishedArticles: articles.filter((a) => a.status === 'published').length,
    archivedArticles: articles.filter((a) => a.status === 'archived').length,
    totalUploadedImages: Number(mediaCountRow?.count || 0),
    articlesThisMonth: articles.filter((a) =>
      a.createdAt.startsWith(monthPrefix)
    ).length,
    categoryBreakdown: Array.from(categoryMap.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count),
    recentArticles: articles.slice(0, 6),
    recentActivity: activityRows.map((r) => ({
      id: r.id,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      summary: r.summary,
      actorName: r.actor_name,
      createdAt: r.created_at,
    })),
    complianceRate:
      articles.length > 0
        ? Math.round((compliantCount / articles.length) * 100)
        : 100,
    avgCharacterCount:
      articles.length > 0 ? Math.round(totalChars / articles.length) : 0,
    avgRadioWordCount:
      articles.length > 0 ? Math.round(totalRadioWords / articles.length) : 0,
  };
}

export async function restoreArticlesBatch(
  items: Array<Article & { imageDataUrl?: string | null }>,
  createdBy: string | null,
  actorName: string
): Promise<Article[]> {
  let maxNumber = 0;
  let restoredCount = 0;

  for (const item of items) {
    const match = item.articleNumber?.match(/LI-(\d+)/i);
    const num = match ? Number(match[1]) : 0;
    if (num > maxNumber) maxNumber = num;

    const existing = await db.get<{ id: string }>(
      'SELECT id FROM articles WHERE id = ? OR article_number = ?',
      [item.id, item.articleNumber]
    );
    if (existing) continue;

    let imageId = item.imageId ?? null;
    let imageUrl = item.imageUrl ?? null;
    let thumbnailUrl = item.thumbnailUrl ?? null;

    if (item.imageDataUrl && item.imageDataUrl.startsWith('data:image/')) {
      try {
        const commaIdx = item.imageDataUrl.indexOf(',');
        const header = item.imageDataUrl.slice(0, commaIdx);
        const b64 = item.imageDataUrl.slice(commaIdx + 1);
        const mimeMatch = header.match(/data:(image\/[^;]+)/i);
        const mimeType = mimeMatch ? mimeMatch[1] : 'image/webp';
        const asset = await processAndStoreImage({
          buffer: Buffer.from(b64, 'base64'),
          originalName: `${item.articleNumber || 'restored'}.webp`,
          mimeType,
          createdBy,
        });
        imageId = asset.id;
        imageUrl = asset.url;
        thumbnailUrl = asset.thumbnailUrl;
      } catch {
        // Non-fatal: still restore article text even if image decoding fails
      }
    }

    const articleNumber =
      item.articleNumber || (await db.nextArticleNumber());

    await db.run(
      `INSERT INTO articles (
        id, article_number, headline, subject_name, category, paragraphs_json,
        reporter_name, status, image_id, image_url, thumbnail_url,
        gallery_image_urls_json, identification_warning, identification_confidence,
        ai_analysis_notes, radio_headline, radio_summary_body, radio_link,
        created_at, updated_at, published_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id || crypto.randomUUID(),
        articleNumber,
        (item.headline || 'Restored Article').trim(),
        (item.subjectName || '').trim(),
        normalizeCategory(item.category || 'General News'),
        JSON.stringify(
          (Array.isArray(item.paragraphs) ? item.paragraphs : []).map((p) =>
            String(p).trim()
          )
        ),
        (item.reporterName || DEFAULT_REPORTER).trim(),
        item.status || 'draft',
        imageId,
        imageUrl,
        thumbnailUrl,
        JSON.stringify(item.galleryImageUrls || []),
        item.identificationWarning ?? null,
        item.identificationConfidence || 'high',
        item.aiAnalysisNotes ?? null,
        (item.radioHeadline || item.headline || '').trim(),
        (item.radioSummaryBody || '').trim(),
        (item.radioLink || '').trim(),
        item.createdAt || new Date().toISOString(),
        item.updatedAt || new Date().toISOString(),
        item.publishedAt ?? null,
        createdBy,
      ]
    );
    restoredCount++;
  }

  if (maxNumber > 0) {
    await db.syncCounterAtLeast(maxNumber);
  }

  if (restoredCount > 0) {
    await logActivity({
      action: 'ARTICLES_RESTORED',
      entityType: 'article',
      summary: `Restored ${restoredCount} previous article(s) after server restart`,
      actorName,
    });
  }

  return listArticles({ sort: 'newest' });
}
