import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { envConfig, UPLOADS_DIR } from '../config.js';
import { db } from '../db/index.js';
import type { MediaAsset } from '../../shared/types.js';

const IMAGES_DIR = path.join(UPLOADS_DIR, 'images');
const THUMBS_DIR = path.join(UPLOADS_DIR, 'thumbs');

fs.mkdirSync(IMAGES_DIR, { recursive: true });
fs.mkdirSync(THUMBS_DIR, { recursive: true });

function useSupabaseStorage(): boolean {
  return Boolean(envConfig.supabaseUrl && envConfig.supabaseServiceRoleKey);
}

async function uploadToSupabase(
  objectPath: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  const baseUrl = envConfig.supabaseUrl.replace(/\/+$/, '');
  const bucket = envConfig.supabaseStorageBucket;
  const uploadUrl = `${baseUrl}/storage/v1/object/${bucket}/${objectPath}`;
  const res = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${envConfig.supabaseServiceRoleKey}`,
      apikey: envConfig.supabaseServiceRoleKey,
      'Content-Type': contentType,
      'x-upsert': 'true',
    },
    body: new Uint8Array(buffer),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Supabase storage upload failed: ${errText}`);
  }
  return `${baseUrl}/storage/v1/object/public/${bucket}/${objectPath}`;
}

export async function processAndStoreImage(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  createdBy: string | null;
}): Promise<MediaAsset> {
  const id = crypto.randomUUID();
  const baseSharp = sharp(params.buffer, { failOn: 'none' }).rotate();
  const metadata = await baseSharp.metadata();

  // Optimize main image: max 1920px wide, crisp WebP
  const optimizedBuffer = await baseSharp
    .clone()
    .resize({ width: 1920, height: 1080, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer();

  const optimizedMeta = await sharp(optimizedBuffer).metadata();

  // Generate thumbnail: 640x360 cover/inside WebP
  const thumbBuffer = await baseSharp
    .clone()
    .resize({ width: 640, height: 360, fit: 'cover', position: 'centre' })
    .webp({ quality: 80 })
    .toBuffer();

  const fileName = `${id}.webp`;
  const thumbName = `${id}_thumb.webp`;
  const localImagePath = path.join(IMAGES_DIR, fileName);
  const localThumbPath = path.join(THUMBS_DIR, thumbName);

  // Always cache locally so AI vision reads quickly without extra roundtrip,
  // and mirror to Supabase Storage if configured.
  await fs.promises.writeFile(localImagePath, optimizedBuffer);
  await fs.promises.writeFile(localThumbPath, thumbBuffer);

  let url = `/uploads/images/${fileName}`;
  let thumbnailUrl = `/uploads/thumbs/${thumbName}`;
  let storageProvider: 'local' | 'supabase' = 'local';
  let imageBase64: string | null = null;
  let thumbBase64: string | null = null;

  if (useSupabaseStorage()) {
    url = await uploadToSupabase(`images/${fileName}`, optimizedBuffer, 'image/webp');
    thumbnailUrl = await uploadToSupabase(
      `thumbs/${thumbName}`,
      thumbBuffer,
      'image/webp'
    );
    storageProvider = 'supabase';
  } else if (db.backend === 'postgres') {
    // Persist optimized WebP binaries in Postgres when no external object store is configured
    imageBase64 = optimizedBuffer.toString('base64');
    thumbBase64 = thumbBuffer.toString('base64');
    url = `/api/media/${id}/image`;
    thumbnailUrl = `/api/media/${id}/thumb`;
  }

  const now = new Date().toISOString();
  const width = optimizedMeta.width || metadata.width || 0;
  const height = optimizedMeta.height || metadata.height || 0;

  await db.run(
    `INSERT INTO media_assets (id, original_name, mime_type, size_bytes, width, height, url, thumbnail_url, storage_provider, file_path, image_base64, thumb_base64, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.originalName,
      'image/webp',
      optimizedBuffer.length,
      width,
      height,
      url,
      thumbnailUrl,
      storageProvider,
      localImagePath,
      imageBase64,
      thumbBase64,
      params.createdBy,
      now,
    ]
  );

  return {
    id,
    originalName: params.originalName,
    mimeType: 'image/webp',
    sizeBytes: optimizedBuffer.length,
    width,
    height,
    url,
    thumbnailUrl,
    storageProvider,
    createdAt: now,
  };
}

export async function getMediaBuffer(mediaId: string): Promise<{
  asset: MediaAsset;
  buffer: Buffer;
  mimeType: string;
} | null> {
  const row = await db.get<{
    id: string;
    original_name: string;
    mime_type: string;
    size_bytes: number;
    width: number;
    height: number;
    url: string;
    thumbnail_url: string;
    storage_provider: 'local' | 'supabase';
    file_path: string;
    image_base64: string | null;
    thumb_base64: string | null;
    created_at: string;
  }>('SELECT * FROM media_assets WHERE id = ?', [mediaId]);

  if (!row) return null;

  let buffer: Buffer;
  if (fs.existsSync(row.file_path)) {
    buffer = await fs.promises.readFile(row.file_path);
  } else if (row.image_base64) {
    buffer = Buffer.from(row.image_base64, 'base64');
  } else if (row.url.startsWith('http')) {
    const res = await fetch(row.url);
    if (!res.ok) throw new Error('Failed to fetch media asset from remote storage');
    buffer = Buffer.from(await res.arrayBuffer());
  } else {
    throw new Error('Media file missing on disk');
  }

  return {
    asset: {
      id: row.id,
      originalName: row.original_name,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      width: row.width,
      height: row.height,
      url: row.url,
      thumbnailUrl: row.thumbnail_url,
      storageProvider: row.storage_provider,
      createdAt: row.created_at,
    },
    buffer,
    mimeType: row.mime_type,
  };
}

export async function getMediaBinary(
  mediaId: string,
  variant: 'image' | 'thumb'
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const row = await db.get<{
    mime_type: string;
    file_path: string;
    image_base64: string | null;
    thumb_base64: string | null;
  }>(
    'SELECT mime_type, file_path, image_base64, thumb_base64 FROM media_assets WHERE id = ?',
    [mediaId]
  );
  if (!row) return null;

  if (variant === 'thumb') {
    const thumbPath = path.join(THUMBS_DIR, `${mediaId}_thumb.webp`);
    if (fs.existsSync(thumbPath)) {
      return {
        buffer: await fs.promises.readFile(thumbPath),
        mimeType: row.mime_type,
      };
    }
    if (row.thumb_base64) {
      return {
        buffer: Buffer.from(row.thumb_base64, 'base64'),
        mimeType: row.mime_type,
      };
    }
  }

  if (fs.existsSync(row.file_path)) {
    return {
      buffer: await fs.promises.readFile(row.file_path),
      mimeType: row.mime_type,
    };
  }
  if (row.image_base64) {
    return {
      buffer: Buffer.from(row.image_base64, 'base64'),
      mimeType: row.mime_type,
    };
  }
  return null;
}
