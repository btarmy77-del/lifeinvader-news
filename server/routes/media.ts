import { Router } from 'express';
import multer from 'multer';
import {
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import {
  getMediaBinary,
  processAndStoreImage,
} from '../services/storageService.js';
import { db, logActivity } from '../db/index.js';

export const mediaRouter = Router();

const ALLOWED_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB per screenshot
    files: 50,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIMES.has(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(
        new Error(
          `Unsupported file format (${file.mimetype}). Supported formats: PNG, JPG, JPEG, WEBP.`
        )
      );
    }
  },
});

mediaRouter.post(
  '/upload',
  requireAuth,
  upload.array('images', 50),
  async (req: AuthenticatedRequest, res) => {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        res.status(400).json({ error: 'No valid image files uploaded.' });
        return;
      }

      const assets = [];
      for (const file of files) {
        const asset = await processAndStoreImage({
          buffer: file.buffer,
          originalName: file.originalname,
          mimeType: file.mimetype,
          createdBy: req.user?.sub || null,
        });
        assets.push(asset);
      }

      await logActivity({
        action: 'MEDIA_UPLOADED',
        entityType: 'media',
        entityId: assets[0]?.id ?? null,
        summary: `Uploaded ${assets.length} screenshot${assets.length > 1 ? 's' : ''}`,
        actorName: req.user?.name || 'Reporter',
      });

      res.status(201).json({ assets });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Image upload failed.',
      });
    }
  }
);

mediaRouter.get('/', requireAuth, async (_req, res) => {
  try {
    const rows = await db.all<{
      id: string;
      original_name: string;
      mime_type: string;
      size_bytes: number;
      width: number;
      height: number;
      url: string;
      thumbnail_url: string;
      storage_provider: 'local' | 'supabase';
      created_at: string;
    }>('SELECT * FROM media_assets ORDER BY created_at DESC LIMIT 100');

    res.json({
      assets: rows.map((r) => ({
        id: r.id,
        originalName: r.original_name,
        mimeType: r.mime_type,
        sizeBytes: r.size_bytes,
        width: r.width,
        height: r.height,
        url: r.url,
        thumbnailUrl: r.thumbnail_url,
        storageProvider: r.storage_provider,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load media.',
    });
  }
});

mediaRouter.get('/:id/:variant', requireAuth, async (req, res) => {
  try {
    const variant = req.params.variant === 'thumb' ? 'thumb' : 'image';
    const media = await getMediaBinary(String(req.params.id), variant);
    if (!media) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(media.buffer);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to read image.',
    });
  }
});
