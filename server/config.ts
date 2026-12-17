import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');
const STORAGE_BASE = process.env.PERSISTENT_DIR?.trim()
  ? path.resolve(process.env.PERSISTENT_DIR.trim())
  : path.join(ROOT_DIR, 'server');
export const DATA_DIR = path.join(STORAGE_BASE, 'data');
export const UPLOADS_DIR = path.join(STORAGE_BASE, 'uploads');

export const envConfig = {
  port: Number(process.env.PORT || 3001),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret:
    process.env.JWT_SECRET ||
    'lifeinvader-dev-jwt-secret-change-in-production-32chars',
  settingsEncryptionKey:
    process.env.SETTINGS_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    'lifeinvader-dev-encryption-key-change-in-production',
  databaseUrl: process.env.DATABASE_URL?.trim() || '',
  supabaseUrl: process.env.SUPABASE_URL?.trim() || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '',
  supabaseStorageBucket:
    process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'lifeinvader-media',
  aiProvider: (process.env.AI_PROVIDER?.trim() || 'gemini') as
    | 'gemini'
    | 'openai'
    | 'custom',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  openaiApiKey: process.env.OPENAI_API_KEY?.trim() || '',
  openaiModel: process.env.OPENAI_MODEL?.trim() || 'gpt-4o',
  aiBaseUrl: process.env.AI_BASE_URL?.trim() || '',
  humanizerAiEnabled: process.env.HUMANIZER_AI_ENABLED === 'true',
};
