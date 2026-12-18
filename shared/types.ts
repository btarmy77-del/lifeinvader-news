export const ARTICLE_CATEGORIES = [
  'Businesses',
  'Government Departments',
  'Events',
  'Organizations',
  'Community News',
  'Entertainment',
  'Public Services',
  'General News',
] as const;

export type ArticleCategory = (typeof ARTICLE_CATEGORIES)[number];

export type ArticleStatus = 'draft' | 'published' | 'archived';

export type AIProvider = 'gemini' | 'openai' | 'custom';

export type WritingTone =
  | 'Journalistic'
  | 'Formal'
  | 'Engaging'
  | 'Investigative'
  | 'Concise';

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'editor';
  createdAt: string;
}

export interface MediaAsset {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  url: string;
  thumbnailUrl: string;
  storageProvider: 'local' | 'supabase';
  createdAt: string;
}

export interface Article {
  id: string;
  articleNumber: string; // e.g., LI-0001
  headline: string;
  subjectName: string;
  category: ArticleCategory;
  paragraphs: [string, string, string, string] | string[];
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
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  createdBy: string | null;
}

export interface ActivityLog {
  id: string;
  action: string;
  entityType: 'article' | 'media' | 'settings' | 'auth' | 'ai';
  entityId: string | null;
  summary: string;
  actorName: string;
  createdAt: string;
}

export interface AppSettings {
  defaultReporter: string;
  minCharacters: number;
  maxCharacters: number;
  requiredParagraphs: number;
  radioMinWords: number;
  radioMaxWords: number;
  radioIntroTemplate: string;
  radioClosingTemplate: string;
  radioCreditTemplate: string;
  aiProvider: AIProvider;
  aiModel: string;
  aiBaseUrl: string;
  aiTemperature: number;
  aiImageDetail: 'high' | 'low' | 'auto';
  aiStyleInstructions: string;
  hasGeminiKey: boolean;
  hasOpenAIKey: boolean;
  hasCustomKey: boolean;
  maskedGeminiKey: string | null;
  maskedOpenAIKey: string | null;
  maskedCustomKey: string | null;
  geminiKeySource: 'env' | 'database' | null;
  openaiKeySource: 'env' | 'database' | null;
  customKeySource: 'env' | 'database' | null;
  databaseBackend: 'sqlite' | 'postgres';
  storageBackend: 'local' | 'supabase';
}

export interface DashboardStats {
  totalArticles: number;
  totalDrafts: number;
  publishedArticles: number;
  archivedArticles: number;
  totalUploadedImages: number;
  articlesThisMonth: number;
  categoryBreakdown: Array<{ category: string; count: number }>;
  recentArticles: Article[];
  recentActivity: ActivityLog[];
  complianceRate: number;
  avgCharacterCount: number;
  avgRadioWordCount: number;
}

export interface ArticleValidationResult {
  isValid: boolean;
  characterCount: number;
  totalWithCreditCount: number;
  paragraphCount: number;
  hasHeadline: boolean;
  hasReporter: boolean;
  errors: string[];
  warnings: string[];
}

export interface RadioValidationResult {
  isValid: boolean;
  totalWordCount: number;
  summaryBodyWordCount: number;
  hasHeadline: boolean;
  hasSummaryBody: boolean;
  hasReporterCredit: boolean;
  hasGreeting: boolean;
  hasClosing: boolean;
  errors: string[];
}
