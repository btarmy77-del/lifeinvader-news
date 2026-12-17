export type HumanizationMode =
  | 'news'
  | 'casual'
  | 'academic'
  | 'professional'
  | 'conversational'
  | 'simple'
  | 'creative'
  | 'custom';

export type RewritingIntensity = 'light' | 'balanced' | 'deep';

export type ModelTier = 'default' | 'pro' | 'fast';

export interface ModeDefinition {
  id: HumanizationMode;
  label: string;
  shortLabel: string;
  description: string;
  temperature: number;
  guidance: string;
}

export interface DetectedLanguage {
  code: string;
  name: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface ProtectedEntities {
  numbers: string[];
  urls: string[];
  citations: string[];
  properTerms: string[];
}

export interface TextAnalysis {
  wordCount: number;
  charCount: number;
  sentenceCount: number;
  paragraphCount: number;
  avgSentenceLength: number;
  sentenceLengthStdDev: number;
  burstinessScore: number;
  readabilityScore: number;
  detectedLanguage: DetectedLanguage;
  clicheMatches: string[];
  participialTails: number;
  uniformSentenceRuns: number;
  aiCadenceScore: number;
  repetitiveOpeners: string[];
  protectedEntities: ProtectedEntities;
}

export interface QualityCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface QualityReport {
  overallScore: number;
  missingNumbers: string[];
  missingCitations: string[];
  missingUrls: string[];
  paragraphCountPreserved: boolean;
  lengthRatio: number;
  inputBurstiness: number;
  outputBurstiness: number;
  burstinessDelta: number;
  inputAiCadence: number;
  outputAiCadence: number;
  checks: QualityCheckItem[];
  warnings: string[];
}

export interface ParagraphSegment {
  index: number;
  original: string;
  rewritten: string;
  type: 'heading' | 'list-item' | 'blockquote' | 'code' | 'paragraph';
  prefix: string;
}

export interface VariationResult {
  id: string;
  index: number;
  text: string;
  paragraphs: ParagraphSegment[];
  analysis: TextAnalysis;
  quality: QualityReport;
}

export interface HumanizeRequestPayload {
  text: string;
  mode: HumanizationMode;
  customStyle?: string;
  intensity: RewritingIntensity;
  editorialPolish?: boolean;
  modelTier?: ModelTier;
  preserveFormatting: boolean;
  paragraphByParagraph: boolean;
  variations: 1 | 2 | 3;
  targetLanguage?: string;
  paragraphIndex?: number;
  contextBefore?: string;
  contextAfter?: string;
}

export interface HumanizeResponsePayload {
  variations: VariationResult[];
  inputAnalysis: TextAnalysis;
  detectedLanguage: DetectedLanguage;
  effectiveLanguage: string;
  provider: {
    id: string;
    model: string;
  };
  chunksProcessed: number;
  durationMs: number;
}
