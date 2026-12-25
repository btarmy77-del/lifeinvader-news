import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import { DATA_DIR, envConfig } from '../config.js';
import { hashPassword } from '../crypto.js';
import {
  DEFAULT_MAX_CHARS,
  DEFAULT_MIN_CHARS,
  DEFAULT_PARAGRAPH_COUNT,
  DEFAULT_RADIO_CLOSING,
  DEFAULT_RADIO_CREDIT_TEMPLATE,
  DEFAULT_RADIO_INTRO,
  DEFAULT_RADIO_MAX_WORDS,
  DEFAULT_RADIO_MIN_WORDS,
  DEFAULT_REPORTER,
} from '../../shared/validation.js';

export type DbBackend = 'sqlite' | 'postgres';

class DatabaseClient {
  public backend: DbBackend;
  private sqlite: DatabaseSync | null = null;
  private pgPool: Pool | null = null;

  constructor() {
    if (envConfig.databaseUrl) {
      this.backend = 'postgres';
      this.pgPool = new Pool({
        connectionString: envConfig.databaseUrl,
        ssl: envConfig.databaseUrl.includes('localhost')
          ? undefined
          : { rejectUnauthorized: false },
      });
    } else {
      this.backend = 'sqlite';
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const dbPath = path.join(DATA_DIR, 'lifeinvader.db');
      this.sqlite = new DatabaseSync(dbPath);
      this.sqlite.exec('PRAGMA journal_mode = WAL;');
      this.sqlite.exec('PRAGMA foreign_keys = ON;');
    }
  }

  private convertPlaceholders(sql: string): string {
    if (this.backend === 'sqlite') return sql;
    let index = 0;
    return sql.replace(/\?/g, () => `$${++index}`);
  }

  public async all<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T[]> {
    if (this.backend === 'sqlite' && this.sqlite) {
      const stmt = this.sqlite.prepare(sql);
      return stmt.all(...(params as (string | number | null)[])) as T[];
    }
    if (this.pgPool) {
      const res = await this.pgPool.query(
        this.convertPlaceholders(sql),
        params
      );
      return res.rows as T[];
    }
    throw new Error('Database not initialized');
  }

  public async get<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T | undefined> {
    const rows = await this.all<T>(sql, params);
    return rows[0];
  }

  public async run(sql: string, params: unknown[] = []): Promise<void> {
    if (this.backend === 'sqlite' && this.sqlite) {
      const stmt = this.sqlite.prepare(sql);
      stmt.run(...(params as (string | number | null)[]));
      return;
    }
    if (this.pgPool) {
      await this.pgPool.query(this.convertPlaceholders(sql), params);
      return;
    }
    throw new Error('Database not initialized');
  }

  public async init(): Promise<void> {
    const schemaStatements = [
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'editor',
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS counters (
        key TEXT PRIMARY KEY,
        value INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS media_assets (
        id TEXT PRIMARY KEY,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        width INTEGER NOT NULL DEFAULT 0,
        height INTEGER NOT NULL DEFAULT 0,
        url TEXT NOT NULL,
        thumbnail_url TEXT NOT NULL,
        storage_provider TEXT NOT NULL DEFAULT 'local',
        file_path TEXT NOT NULL,
        image_base64 TEXT,
        thumb_base64 TEXT,
        created_by TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS articles (
        id TEXT PRIMARY KEY,
        article_number TEXT UNIQUE NOT NULL,
        headline TEXT NOT NULL,
        subject_name TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL,
        paragraphs_json TEXT NOT NULL,
        reporter_name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        image_id TEXT,
        image_url TEXT,
        thumbnail_url TEXT,
        gallery_image_urls_json TEXT NOT NULL DEFAULT '[]',
        identification_warning TEXT,
        identification_confidence TEXT NOT NULL DEFAULT 'high',
        ai_analysis_notes TEXT,
        radio_headline TEXT NOT NULL,
        radio_summary_body TEXT NOT NULL,
        radio_link TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        published_at TEXT,
        created_by TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS activity_logs (
        id TEXT PRIMARY KEY,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        summary TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
    ];

    for (const stmt of schemaStatements) {
      await this.run(stmt);
    }

    // Backfill image_base64 / thumb_base64 columns on existing databases
    if (this.backend === 'postgres') {
      await this.run(
        'ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS image_base64 TEXT'
      );
      await this.run(
        'ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS thumb_base64 TEXT'
      );
      await this.run(
        "ALTER TABLE articles ADD COLUMN IF NOT EXISTS radio_link TEXT NOT NULL DEFAULT ''"
      );
    } else if (this.sqlite) {
      const cols = this.sqlite
        .prepare('PRAGMA table_info(media_assets)')
        .all() as Array<{ name: string }>;
      if (!cols.some((c) => c.name === 'image_base64')) {
        this.sqlite.exec('ALTER TABLE media_assets ADD COLUMN image_base64 TEXT');
      }
      if (!cols.some((c) => c.name === 'thumb_base64')) {
        this.sqlite.exec('ALTER TABLE media_assets ADD COLUMN thumb_base64 TEXT');
      }
      const artCols = this.sqlite
        .prepare('PRAGMA table_info(articles)')
        .all() as Array<{ name: string }>;
      if (!artCols.some((c) => c.name === 'radio_link')) {
        this.sqlite.exec(
          "ALTER TABLE articles ADD COLUMN radio_link TEXT NOT NULL DEFAULT ''"
        );
      }
    }

    // Ensure sequential article counter starts at 0 (next will be LI-0001),
    // and never drops below any existing article number in the database.
    const existingCounter = await this.get<{ value: number }>(
      'SELECT value FROM counters WHERE key = ?',
      ['article_number']
    );
    if (!existingCounter) {
      await this.run('INSERT INTO counters (key, value) VALUES (?, ?)', [
        'article_number',
        0,
      ]);
    }

    // Seed default settings if absent
    const now = new Date().toISOString();
    const effectiveEnvProvider =
      envConfig.aiProvider === 'openai' &&
      !envConfig.openaiApiKey &&
      envConfig.geminiApiKey
        ? 'gemini'
        : envConfig.aiProvider === 'gemini' &&
          !envConfig.geminiApiKey &&
          envConfig.openaiApiKey
        ? 'openai'
        : envConfig.aiProvider;

    const defaults: Record<string, string> = {
      defaultReporter: DEFAULT_REPORTER,
      minCharacters: String(DEFAULT_MIN_CHARS),
      maxCharacters: String(DEFAULT_MAX_CHARS),
      requiredParagraphs: String(DEFAULT_PARAGRAPH_COUNT),
      radioMinWords: String(DEFAULT_RADIO_MIN_WORDS),
      radioMaxWords: String(DEFAULT_RADIO_MAX_WORDS),
      radioIntroTemplate: DEFAULT_RADIO_INTRO,
      radioCreditTemplate: DEFAULT_RADIO_CREDIT_TEMPLATE,
      radioClosingTemplate: DEFAULT_RADIO_CLOSING,
      aiProvider: effectiveEnvProvider,
      aiModel:
        effectiveEnvProvider === 'openai'
          ? envConfig.openaiModel
          : envConfig.geminiModel,
      aiBaseUrl: envConfig.aiBaseUrl,
      aiTemperature: '0.4',
      aiImageDetail: 'high',
      aiStyleInstructions:
        'Maintain strict neutral, factual GTA 5 / Los Santos newspaper journalism. Rely exclusively on visible signage, architecture, vehicles, uniforms, and scene details. Never fabricate prices, ownership, or unverified claims.',
    };

    for (const [key, val] of Object.entries(defaults)) {
      const found = await this.get<{ key: string }>(
        'SELECT key FROM settings WHERE key = ?',
        [key]
      );
      if (!found) {
        await this.run(
          'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
          [key, val, now]
        );
      }
    }

    // Upgrade legacy default radioMinWords ('70') to the updated default ('85')
    const currentRadioMin = await this.get<{ value: string }>(
      'SELECT value FROM settings WHERE key = ?',
      ['radioMinWords']
    );
    if (currentRadioMin?.value === '70') {
      await this.run(
        'UPDATE settings SET value = ?, updated_at = ? WHERE key = ?',
        [String(DEFAULT_RADIO_MIN_WORDS), now, 'radioMinWords']
      );
    }

    // Seed initial newsroom admin account if no users exist yet
    const userCount = await this.get<{ count: number | string }>(
      'SELECT COUNT(*) as count FROM users'
    );
    if (Number(userCount?.count || 0) === 0) {
      await this.run(
        'INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [
          crypto.randomUUID(),
          'editor@lifeinvader.ls',
          'Mortal IceBerg',
          hashPassword('LifeInvader2026!'),
          'admin',
          now,
        ]
      );
    }
  }

  public async nextArticleNumber(): Promise<string> {
    if (this.backend === 'sqlite' && this.sqlite) {
      this.sqlite.exec('BEGIN IMMEDIATE');
      try {
        const row = this.sqlite
          .prepare('SELECT value FROM counters WHERE key = ?')
          .get('article_number') as { value: number } | undefined;
        const nextVal = (row?.value ?? 0) + 1;
        this.sqlite
          .prepare('UPDATE counters SET value = ? WHERE key = ?')
          .run(nextVal, 'article_number');
        this.sqlite.exec('COMMIT');
        return `LI-${String(nextVal).padStart(4, '0')}`;
      } catch (err) {
        this.sqlite.exec('ROLLBACK');
        throw err;
      }
    }

    if (this.pgPool) {
      const res = await this.pgPool.query<{ value: number }>(
        `UPDATE counters SET value = value + 1 WHERE key = 'article_number' RETURNING value`
      );
      const nextVal = res.rows[0]?.value ?? 1;
      return `LI-${String(nextVal).padStart(4, '0')}`;
    }
    throw new Error('Database not initialized');
  }

  public async syncCounterAtLeast(minValue: number): Promise<void> {
    if (minValue <= 0) return;
    if (this.backend === 'sqlite' && this.sqlite) {
      this.sqlite
        .prepare(
          'UPDATE counters SET value = MAX(value, ?) WHERE key = ?'
        )
        .run(minValue, 'article_number');
      return;
    }
    if (this.pgPool) {
      await this.pgPool.query(
        `UPDATE counters SET value = GREATEST(value, $1) WHERE key = 'article_number'`,
        [minValue]
      );
    }
  }
}

export const db = new DatabaseClient();

export async function logActivity(params: {
  action: string;
  entityType: 'article' | 'media' | 'settings' | 'auth' | 'ai';
  entityId?: string | null;
  summary: string;
  actorName: string;
}): Promise<void> {
  await db.run(
    'INSERT INTO activity_logs (id, action, entity_type, entity_id, summary, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      crypto.randomUUID(),
      params.action,
      params.entityType,
      params.entityId ?? null,
      params.summary,
      params.actorName,
      new Date().toISOString(),
    ]
  );
}
