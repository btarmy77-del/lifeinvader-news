import { db } from '../db/index.js';
import { envConfig } from '../config.js';
import { decryptSecret, encryptSecret, maskApiKey } from '../crypto.js';
import type { AIProvider, AppSettings } from '../../shared/types.js';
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

export interface ResolvedAISecrets {
  provider: AIProvider;
  model: string;
  baseUrl: string;
  temperature: number;
  imageDetail: 'high' | 'low' | 'auto';
  styleInstructions: string;
  geminiApiKey: string;
  openaiApiKey: string;
  customApiKey: string;
}

async function getSettingsMap(): Promise<Map<string, string>> {
  const rows = await db.all<{ key: string; value: string }>(
    'SELECT key, value FROM settings'
  );
  return new Map(rows.map((r) => [r.key, r.value]));
}

export async function getResolvedAISecrets(): Promise<ResolvedAISecrets> {
  const map = await getSettingsMap();
  const dbGemini = decryptSecret(map.get('encryptedGeminiKey') || '');
  const dbOpenai = decryptSecret(map.get('encryptedOpenAIKey') || '');
  const dbCustom = decryptSecret(map.get('encryptedCustomKey') || '');

  const geminiApiKey = dbGemini || envConfig.geminiApiKey;
  const openaiApiKey = dbOpenai || envConfig.openaiApiKey;
  const customApiKey = dbCustom || envConfig.openaiApiKey;

  const storedProvider =
    ((map.get('aiProvider') || envConfig.aiProvider) as AIProvider) || 'gemini';
  let provider = storedProvider;
  if (provider === 'openai' && !openaiApiKey && geminiApiKey) {
    provider = 'gemini';
  } else if (provider === 'gemini' && !geminiApiKey && openaiApiKey) {
    provider = 'openai';
  }
  const providerAutoSwitched = provider !== storedProvider;

  const defaultModel =
    provider === 'openai'
      ? envConfig.openaiModel
      : provider === 'gemini'
      ? envConfig.geminiModel
      : 'gpt-4o';

  return {
    provider,
    model: providerAutoSwitched
      ? defaultModel
      : map.get('aiModel') || defaultModel,
    baseUrl: map.get('aiBaseUrl') ?? envConfig.aiBaseUrl,
    temperature: Math.min(1, Math.max(0, Number(map.get('aiTemperature') || 0.4))),
    imageDetail:
      ((map.get('aiImageDetail') || 'high') as 'high' | 'low' | 'auto'),
    styleInstructions: map.get('aiStyleInstructions') || '',
    geminiApiKey,
    openaiApiKey,
    customApiKey,
  };
}

export async function getPublicSettings(): Promise<AppSettings> {
  const map = await getSettingsMap();
  const secrets = await getResolvedAISecrets();
  const dbGemini = decryptSecret(map.get('encryptedGeminiKey') || '');
  const dbOpenai = decryptSecret(map.get('encryptedOpenAIKey') || '');
  const dbCustom = decryptSecret(map.get('encryptedCustomKey') || '');

  return {
    defaultReporter: map.get('defaultReporter') || DEFAULT_REPORTER,
    minCharacters: Number(map.get('minCharacters') || DEFAULT_MIN_CHARS),
    maxCharacters: Number(map.get('maxCharacters') || DEFAULT_MAX_CHARS),
    requiredParagraphs: Number(
      map.get('requiredParagraphs') || DEFAULT_PARAGRAPH_COUNT
    ),
    radioMinWords: Number(map.get('radioMinWords') || DEFAULT_RADIO_MIN_WORDS),
    radioMaxWords: Number(map.get('radioMaxWords') || DEFAULT_RADIO_MAX_WORDS),
    radioIntroTemplate: map.get('radioIntroTemplate') || DEFAULT_RADIO_INTRO,
    radioCreditTemplate:
      map.get('radioCreditTemplate') || DEFAULT_RADIO_CREDIT_TEMPLATE,
    radioClosingTemplate:
      map.get('radioClosingTemplate') || DEFAULT_RADIO_CLOSING,
    aiProvider: secrets.provider,
    aiModel: secrets.model,
    aiBaseUrl: secrets.baseUrl,
    aiTemperature: secrets.temperature,
    aiImageDetail: secrets.imageDetail,
    aiStyleInstructions: secrets.styleInstructions,
    hasGeminiKey: Boolean(secrets.geminiApiKey),
    hasOpenAIKey: Boolean(secrets.openaiApiKey),
    hasCustomKey: Boolean(secrets.customApiKey),
    maskedGeminiKey: maskApiKey(secrets.geminiApiKey),
    maskedOpenAIKey: maskApiKey(secrets.openaiApiKey),
    maskedCustomKey: maskApiKey(secrets.customApiKey),
    geminiKeySource: envConfig.geminiApiKey
      ? 'env'
      : dbGemini
      ? 'database'
      : null,
    openaiKeySource: envConfig.openaiApiKey
      ? 'env'
      : dbOpenai
      ? 'database'
      : null,
    customKeySource: dbCustom ? 'database' : null,
    databaseBackend: db.backend,
    storageBackend:
      envConfig.supabaseUrl && envConfig.supabaseServiceRoleKey
        ? 'supabase'
        : 'local',
  };
}

export async function updateSettings(
  patch: Partial<
    Omit<
      AppSettings,
      | 'hasGeminiKey'
      | 'hasOpenAIKey'
      | 'hasCustomKey'
      | 'maskedGeminiKey'
      | 'maskedOpenAIKey'
      | 'maskedCustomKey'
      | 'geminiKeySource'
      | 'openaiKeySource'
      | 'customKeySource'
      | 'databaseBackend'
      | 'storageBackend'
    >
  > & {
    geminiApiKey?: string;
    openaiApiKey?: string;
    customApiKey?: string;
  }
): Promise<AppSettings> {
  const now = new Date().toISOString();
  const entries: Array<[string, string]> = [];

  const stringFields: Array<[keyof typeof patch, string]> = [
    ['defaultReporter', 'defaultReporter'],
    ['radioIntroTemplate', 'radioIntroTemplate'],
    ['radioCreditTemplate', 'radioCreditTemplate'],
    ['radioClosingTemplate', 'radioClosingTemplate'],
    ['aiProvider', 'aiProvider'],
    ['aiModel', 'aiModel'],
    ['aiBaseUrl', 'aiBaseUrl'],
    ['aiImageDetail', 'aiImageDetail'],
    ['aiStyleInstructions', 'aiStyleInstructions'],
  ];

  for (const [prop, dbKey] of stringFields) {
    const val = patch[prop];
    if (typeof val === 'string') {
      entries.push([dbKey, val]);
    }
  }

  const numberFields: Array<[keyof typeof patch, string]> = [
    ['minCharacters', 'minCharacters'],
    ['maxCharacters', 'maxCharacters'],
    ['requiredParagraphs', 'requiredParagraphs'],
    ['radioMinWords', 'radioMinWords'],
    ['radioMaxWords', 'radioMaxWords'],
    ['aiTemperature', 'aiTemperature'],
  ];

  for (const [prop, dbKey] of numberFields) {
    const val = patch[prop];
    if (typeof val === 'number' && !Number.isNaN(val)) {
      entries.push([dbKey, String(val)]);
    }
  }

  if (typeof patch.geminiApiKey === 'string') {
    entries.push([
      'encryptedGeminiKey',
      patch.geminiApiKey.trim() ? encryptSecret(patch.geminiApiKey.trim()) : '',
    ]);
  }
  if (typeof patch.openaiApiKey === 'string') {
    entries.push([
      'encryptedOpenAIKey',
      patch.openaiApiKey.trim() ? encryptSecret(patch.openaiApiKey.trim()) : '',
    ]);
  }
  if (typeof patch.customApiKey === 'string') {
    entries.push([
      'encryptedCustomKey',
      patch.customApiKey.trim() ? encryptSecret(patch.customApiKey.trim()) : '',
    ]);
  }

  for (const [key, value] of entries) {
    const existing = await db.get<{ key: string }>(
      'SELECT key FROM settings WHERE key = ?',
      [key]
    );
    if (existing) {
      await db.run(
        'UPDATE settings SET value = ?, updated_at = ? WHERE key = ?',
        [value, now, key]
      );
    } else {
      await db.run(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
        [key, value, now]
      );
    }
  }

  return getPublicSettings();
}
