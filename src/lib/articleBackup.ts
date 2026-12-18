import type { Article } from '../../shared/types';

export type BackedUpArticle = Article & { imageDataUrl?: string | null };

const DB_NAME = 'lifeinvader_news_backup_v1';
const STORE_NAME = 'snapshots';
const SNAPSHOT_KEY = 'articles_latest';
const IMAGE_CACHE = new Map<string, string>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function resolveImageDataUrl(art: Article): Promise<string | null> {
  if (!art.imageUrl) return null;
  if (art.imageUrl.startsWith('data:')) return art.imageUrl;
  const cached = IMAGE_CACHE.get(art.imageUrl);
  if (cached) return cached;
  try {
    const res = await fetch(art.imageUrl, { credentials: 'include' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await blobToDataUrl(blob);
    if (dataUrl.startsWith('data:image/')) {
      IMAGE_CACHE.set(art.imageUrl, dataUrl);
      return dataUrl;
    }
    return null;
  } catch {
    return null;
  }
}

export async function readArticleBackup(): Promise<BackedUpArticle[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(SNAPSHOT_KEY);
      req.onsuccess = () => {
        const val = req.result as { articles?: BackedUpArticle[] } | undefined;
        resolve(Array.isArray(val?.articles) ? val.articles : []);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function writeArticleBackup(articles: Article[]): Promise<void> {
  try {
    const existing = await readArticleBackup();
    const existingMap = new Map(existing.map((e) => [e.id, e]));

    const enriched: BackedUpArticle[] = await Promise.all(
      articles.map(async (art) => {
        const prev = existingMap.get(art.id);
        const imageDataUrl =
          prev?.imageDataUrl || (await resolveImageDataUrl(art));
        return { ...art, imageDataUrl };
      })
    );

    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(
        { articles: enriched, updatedAt: new Date().toISOString() },
        SNAPSHOT_KEY
      );
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // non-fatal
  }
}

export async function clearArticleBackup(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(SNAPSHOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}
