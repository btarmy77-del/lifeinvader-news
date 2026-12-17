import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  FileText,
  Loader2,
  Redo2,
  RefreshCw,
  Trash2,
  Undo2,
  Upload,
  Wand2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppSettings, Article } from '../../shared/types';
import { analyzeText } from '../../shared/humanizer/analyzer';
import { SAMPLE_PRESETS } from '../../shared/humanizer/samples';
import type {
  HumanizationMode,
  ModelTier,
  RewritingIntensity,
  VariationResult,
} from '../../shared/humanizer/types';
import { splitParagraphs } from '../../shared/validation';
import { api, ApiError } from '../lib/api';
import { HumanizerControlsBar } from './HumanizerControlsBar';
import { DiffComparison } from './DiffComparison';
import { QualityDrawer } from './QualityDrawer';

type OutputViewTab = 'clean' | 'diff' | 'paragraphs';

interface HumanizerWorkspaceViewProps {
  articles: Article[];
  settings: AppSettings;
  initialArticle?: Article | null;
  onArticleUpdated: (article: Article) => void;
  onOpenEditor: (article: Article) => void;
  onNavigateSettings: () => void;
}

export function HumanizerWorkspaceView({
  articles,
  settings,
  initialArticle,
  onArticleUpdated,
  onOpenEditor,
  onNavigateSettings,
}: HumanizerWorkspaceViewProps) {
  const [inputHistoryStack, setInputHistoryStack] = useState<{
    past: string[];
    present: string;
    future: string[];
  }>({
    past: [],
    present: initialArticle ? initialArticle.paragraphs.join('\n\n') : '',
    future: [],
  });

  const [outputHistoryStack, setOutputHistoryStack] = useState<{
    past: (VariationResult[] | null)[];
    present: VariationResult[] | null;
    future: (VariationResult[] | null)[];
  }>({
    past: [],
    present: null,
    future: [],
  });

  const [linkedArticleId, setLinkedArticleId] = useState<string>(
    initialArticle?.id || ''
  );

  const [mode, setMode] = useState<HumanizationMode>('news');
  const [customStyle, setCustomStyle] = useState<string>('');
  const [intensity, setIntensity] = useState<RewritingIntensity>('balanced');
  const [editorialPolish, setEditorialPolish] = useState<boolean>(true);
  const [modelTier, setModelTier] = useState<ModelTier>('default');
  const [variationsCount, setVariationsCount] = useState<1 | 2 | 3>(1);
  const [preserveFormatting, setPreserveFormatting] = useState<boolean>(true);
  const [paragraphByParagraph, setParagraphByParagraph] =
    useState<boolean>(false);
  const [targetLanguage, setTargetLanguage] = useState<string>('Auto-detect');

  const [activeVariationIdx, setActiveVariationIdx] = useState<number>(0);
  const [viewTab, setViewTab] = useState<OutputViewTab>('clean');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [rerollingParaIdx, setRerollingParaIdx] = useState<number | null>(null);
  const [isExportingDocx, setIsExportingDocx] = useState<boolean>(false);
  const [applyingToArticle, setApplyingToArticle] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [needsConfig, setNeedsConfig] = useState<boolean>(false);
  const [humanizerAiEnabled, setHumanizerAiEnabled] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastMeta, setLastMeta] = useState<{
    providerModel: string;
    durationMs: number;
    effectiveLanguage: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const inputText = inputHistoryStack.present;
  const currentVariations = outputHistoryStack.present;

  const setInputText = useCallback((next: string) => {
    setInputHistoryStack((s) =>
      next === s.present
        ? s
        : { past: [...s.past.slice(-24), s.present], present: next, future: [] }
    );
  }, []);

  const setOutputs = useCallback((next: VariationResult[] | null) => {
    setOutputHistoryStack((s) => ({
      past: [...s.past.slice(-14), s.present],
      present: next,
      future: [],
    }));
  }, []);

  useEffect(() => {
    api.humanizer
      .status()
      .then((res) => setHumanizerAiEnabled(res.aiEnabled))
      .catch(() => setHumanizerAiEnabled(false));
  }, []);

  useEffect(() => {
    if (initialArticle) {
      setLinkedArticleId(initialArticle.id);
      setInputText(initialArticle.paragraphs.join('\n\n'));
      setPreserveFormatting(true);
    }
  }, [initialArticle?.id]);

  const aiReady = Boolean(
    (settings.aiProvider === 'gemini' && settings.hasGeminiKey) ||
      (settings.aiProvider === 'openai' && settings.hasOpenAIKey) ||
      (settings.aiProvider === 'custom' && settings.hasCustomKey)
  );

  const maxInputChars = 25_000;
  const inputAnalysis = useMemo(() => analyzeText(inputText), [inputText]);

  const activeVariation: VariationResult | null = useMemo(() => {
    if (!currentVariations || currentVariations.length === 0) return null;
    return currentVariations[activeVariationIdx] ?? currentVariations[0];
  }, [currentVariations, activeVariationIdx]);

  const linkedArticle = useMemo(
    () => articles.find((a) => a.id === linkedArticleId) || null,
    [articles, linkedArticleId]
  );

  async function handleHumanize() {
    const trimmed = inputText.trim();
    if (!trimmed) {
      setError('Please enter text or select a LifeInvader article to humanize.');
      return;
    }
    if (trimmed.length > maxInputChars) {
      setError(`Input exceeds ${maxInputChars.toLocaleString()} characters.`);
      return;
    }
    if (mode === 'custom' && customStyle.trim().length < 3) {
      setError('Please enter custom style instructions (at least 3 chars).');
      return;
    }

    setError(null);
    setNeedsConfig(false);
    setNotice(null);
    setIsLoading(true);

    try {
      const payload = await api.humanizer.run({
        text: inputText,
        mode,
        customStyle: mode === 'custom' ? customStyle : undefined,
        intensity,
        editorialPolish,
        modelTier,
        preserveFormatting,
        paragraphByParagraph,
        variations: variationsCount,
        targetLanguage,
      });

      setOutputs(payload.variations);
      setActiveVariationIdx(0);
      setLastMeta({
        providerModel: payload.provider.model,
        durationMs: payload.durationMs,
        effectiveLanguage: payload.effectiveLanguage,
      });
    } catch (err) {
      if (err instanceof ApiError && err.needsConfiguration) {
        setNeedsConfig(true);
      }
      setError(err instanceof Error ? err.message : 'Humanization failed.');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleRerollParagraph(paragraphIndex: number) {
    if (!activeVariation || isLoading || rerollingParaIdx !== null) return;
    setError(null);
    setRerollingParaIdx(paragraphIndex);

    try {
      const prevPara =
        paragraphIndex > 0
          ? activeVariation.paragraphs[paragraphIndex - 1]?.rewritten
          : undefined;
      const nextPara =
        paragraphIndex < activeVariation.paragraphs.length - 1
          ? activeVariation.paragraphs[paragraphIndex + 1]?.rewritten
          : undefined;

      const payload = await api.humanizer.run({
        text: inputText,
        mode,
        customStyle: mode === 'custom' ? customStyle : undefined,
        intensity,
        editorialPolish,
        modelTier,
        preserveFormatting,
        paragraphByParagraph: false,
        variations: 1,
        targetLanguage,
        paragraphIndex,
        contextBefore: prevPara,
        contextAfter: nextPara,
      });

      const singleVar = payload.variations[0];
      if (!singleVar || !currentVariations) return;
      const updatedPara = singleVar.paragraphs[paragraphIndex];
      if (!updatedPara) return;

      const nextVariations = currentVariations.map((variation, idx) => {
        if (idx !== activeVariationIdx) return variation;
        const updatedParagraphs = variation.paragraphs.map((p, pIdx) =>
          pIdx === paragraphIndex
            ? { ...p, rewritten: updatedPara.rewritten }
            : p
        );
        const rebuiltText = updatedParagraphs
          .map((p, pIdx) => {
            const line =
              p.type === 'code' ? p.rewritten : `${p.prefix}${p.rewritten}`;
            if (pIdx === 0) return line;
            const prev = updatedParagraphs[pIdx - 1];
            return prev.type === 'list-item' && p.type === 'list-item'
              ? `\n${line}`
              : `\n\n${line}`;
          })
          .join('')
          .trim();

        return {
          ...variation,
          text: rebuiltText,
          paragraphs: updatedParagraphs,
          analysis: analyzeText(rebuiltText),
        };
      });

      setOutputs(nextVariations);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to regenerate paragraph.'
      );
    } finally {
      setRerollingParaIdx(null);
    }
  }

  async function handleApplyToLinkedArticle() {
    if (!linkedArticle || !activeVariation) return;
    setApplyingToArticle(true);
    setError(null);
    setNotice(null);

    try {
      const paragraphs = splitParagraphs(activeVariation.text);
      const { article: saved, validation } = await api.articles.update(
        linkedArticle.id,
        { paragraphs }
      );
      onArticleUpdated(saved);
      setNotice(
        validation.isValid
          ? `Applied humanized text to ${saved.articleNumber} (fully compliant: ${validation.characterCount} chars, ${validation.paragraphCount} paragraphs).`
          : `Saved to ${saved.articleNumber} with editorial notes: ${validation.errors.join(
              ' '
            )}`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to apply to article.'
      );
    } finally {
      setApplyingToArticle(false);
    }
  }

  async function handleCopy() {
    if (!activeVariation?.text) return;
    await navigator.clipboard.writeText(activeVariation.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function handleDownloadTxt() {
    if (!activeVariation?.text) return;
    const blob = new Blob([activeVariation.text], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = linkedArticle
      ? `${linkedArticle.articleNumber}-humanized.txt`
      : 'humanized-output.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDownloadDocx() {
    if (!activeVariation?.text || isExportingDocx) return;
    setIsExportingDocx(true);
    setError(null);
    try {
      const blob = await api.humanizer.exportDocx(
        activeVariation.text,
        linkedArticle?.headline || 'Humanized Document'
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = linkedArticle
        ? `${linkedArticle.articleNumber}-humanized.docx`
        : 'humanized-output.docx';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'DOCX export failed.');
    } finally {
      setIsExportingDocx(false);
    }
  }

  async function handleFileImport(file: File) {
    const text = await file.text();
    setInputText(text.slice(0, maxInputChars));
    setError(null);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-extrabold text-white">
            Advanced AI Humanizer Studio
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Eliminate AI clichés, boost sentence variety (burstiness), verify
            factual anchors, and refine LifeInvader drafts into natural prose.
          </p>
        </div>

        {/* Article Library Bridge */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-1.5">
            <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
            <select
              value={linkedArticleId}
              onChange={(e) => {
                const id = e.target.value;
                setLinkedArticleId(id);
                const found = articles.find((a) => a.id === id);
                if (found) {
                  setInputText(found.paragraphs.join('\n\n'));
                  setNotice(`Loaded ${found.articleNumber} into Humanizer.`);
                }
              }}
              className="bg-transparent text-xs text-slate-200 focus:outline-none max-w-[230px]"
            >
              <option value="" className="bg-slate-950">
                Load from Article Library...
              </option>
              {articles.map((art) => (
                <option key={art.id} value={art.id} className="bg-slate-950">
                  {art.articleNumber} — {art.headline.slice(0, 40)}
                </option>
              ))}
            </select>
          </div>
          {linkedArticle && (
            <button
              onClick={() => onOpenEditor(linkedArticle)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-sky-300 cursor-pointer"
            >
              Open Editor <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {!humanizerAiEnabled && (
        <div className="p-4 rounded-2xl bg-sky-500/10 border border-sky-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-sky-100">
            <div className="font-semibold text-sm text-sky-200">
              AI Humanizer Rewriting Stopped (Zero-Token Mode)
            </div>
            <p className="text-sky-200/80 mt-0.5">
              AI rewriting calls are disabled so the Humanizer uses{' '}
              <strong>0 API tokens</strong>. Offline text analysis (Variety,
              AI-pattern risk, Readability, AI cliché detection) still works
              locally with zero API usage.
            </p>
          </div>
        </div>
      )}

      {!aiReady && humanizerAiEnabled && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-100">
              AI provider key not configured. Add your Gemini, OpenAI, or
              compatible API key in Settings to run humanization. Live text
              analysis & cliché detection still work offline!
            </div>
          </div>
          <button
            onClick={onNavigateSettings}
            className="px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 shrink-0 cursor-pointer"
          >
            Configure AI Key
          </button>
        </div>
      )}

      <HumanizerControlsBar
        mode={mode}
        onModeChange={(nextMode) => {
          setMode(nextMode);
          if (nextMode === 'news') setEditorialPolish(true);
        }}
        customStyle={customStyle}
        onCustomStyleChange={setCustomStyle}
        intensity={intensity}
        onIntensityChange={setIntensity}
        editorialPolish={editorialPolish}
        onEditorialPolishChange={setEditorialPolish}
        modelTier={modelTier}
        onModelTierChange={setModelTier}
        variations={variationsCount}
        onVariationsChange={setVariationsCount}
        preserveFormatting={preserveFormatting}
        onPreserveFormattingChange={setPreserveFormatting}
        paragraphByParagraph={paragraphByParagraph}
        onParagraphByParagraphChange={setParagraphByParagraph}
        targetLanguage={targetLanguage}
        onTargetLanguageChange={setTargetLanguage}
        detectedLanguage={
          inputText.trim().length > 0 ? inputAnalysis.detectedLanguage : null
        }
      />

      {/* Sample presets & import */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-slate-400">
            Try sample:
          </span>
          {SAMPLE_PRESETS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => {
                setLinkedArticleId('');
                setInputText(sample.text);
                setMode(sample.recommendedMode);
                setError(null);
              }}
              className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 hover:border-purple-500/50 hover:text-white cursor-pointer"
            >
              {sample.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.markdown,text/plain"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFileImport(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Import .txt / .md
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-2">
          <span>{error}</span>
          {needsConfig && (
            <button
              onClick={onNavigateSettings}
              className="px-3 py-1 rounded-lg bg-rose-500/30 font-semibold cursor-pointer"
            >
              Open Settings
            </button>
          )}
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs">
          {notice}
        </div>
      )}

      {/* Dual Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Left: Input */}
        <div className="li-panel rounded-2xl flex min-h-[430px] flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-white">
                Source Text
              </span>
              {inputText.trim().length > 0 && (
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-sky-300">
                  {inputAnalysis.detectedLanguage.name}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setInputHistoryStack((s) =>
                    s.past.length === 0
                      ? s
                      : {
                          past: s.past.slice(0, -1),
                          present: s.past[s.past.length - 1],
                          future: [s.present, ...s.future],
                        }
                  )
                }
                disabled={inputHistoryStack.past.length === 0}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30 cursor-pointer"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setInputHistoryStack((s) =>
                    s.future.length === 0
                      ? s
                      : {
                          past: [...s.past, s.present],
                          present: s.future[0],
                          future: s.future.slice(1),
                        }
                  )
                }
                disabled={inputHistoryStack.future.length === 0}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30 cursor-pointer"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  const clip = await navigator.clipboard.readText();
                  if (clip) setInputText(clip);
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Paste
              </button>
              <button
                type="button"
                onClick={() => setInputText('')}
                disabled={!inputText}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-30 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          </div>

          <div className="flex-1 p-4">
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Paste AI-generated text, an essay, or load a LifeInvader article above..."
              className="h-full min-h-[290px] w-full resize-none bg-transparent text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 px-4 py-2.5 text-xs text-slate-400">
            <div className="flex items-center gap-2 font-mono-code">
              <span className="text-slate-200 font-semibold">
                {inputAnalysis.wordCount.toLocaleString()} words
              </span>
              <span>·</span>
              <span>
                {inputAnalysis.charCount.toLocaleString()} /{' '}
                {maxInputChars.toLocaleString()} chars
              </span>
            </div>

            {inputAnalysis.wordCount > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-slate-900 border border-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                  Variety: {inputAnalysis.burstinessScore}/100
                </span>
                <span className="rounded-md bg-slate-900 border border-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                  AI-pattern risk: {inputAnalysis.aiCadenceScore}/100
                </span>
                <span className="rounded-md bg-slate-900 border border-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                  Readability: {inputAnalysis.readabilityScore}/100
                </span>
                {inputAnalysis.clicheMatches.length > 0 && (
                  <span
                    className="rounded-md bg-amber-500/15 border border-amber-500/35 px-2 py-0.5 text-[11px] font-medium text-amber-300"
                    title={inputAnalysis.clicheMatches.join(', ')}
                  >
                    {inputAnalysis.clicheMatches.length} AI cliché
                    {inputAnalysis.clicheMatches.length > 1 ? 's' : ''}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Output */}
        <div className="li-panel rounded-2xl flex min-h-[430px] flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-2.5">
            <div className="flex items-center gap-1 rounded-lg bg-slate-950 p-0.5 border border-slate-800">
              {(
                [
                  { id: 'clean', label: 'Output' },
                  { id: 'diff', label: 'Compare' },
                  { id: 'paragraphs', label: 'Paragraphs' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewTab(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                    viewTab === tab.id
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => void handleHumanize()}
                disabled={!humanizerAiEnabled || isLoading || !inputText.trim()}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                />
                Regenerate
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!activeVariation}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownloadTxt}
                disabled={!activeVariation}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                .txt
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadDocx()}
                disabled={!activeVariation || isExportingDocx}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                {isExportingDocx ? '...' : '.docx'}
              </button>
            </div>
          </div>

          {currentVariations && currentVariations.length > 1 && (
            <div className="flex items-center gap-1.5 border-b border-slate-800/80 bg-slate-950/60 px-4 py-2">
              <span className="text-[11px] font-medium text-slate-400 mr-1">
                Variations:
              </span>
              {currentVariations.map((v, idx) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setActiveVariationIdx(idx)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    idx === activeVariationIdx
                      ? 'bg-fuchsia-600 text-white'
                      : 'bg-slate-900 text-slate-300 border border-slate-800'
                  }`}
                >
                  Variation {idx + 1}
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-4">
            {isLoading ? (
              <div className="flex h-full min-h-[290px] flex-col items-center justify-center gap-3 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-fuchsia-400" />
                <div className="text-sm font-medium text-white">
                  Humanizing with natural rhythm & QA checks...
                </div>
                <div className="text-xs text-slate-400">
                  Preserving numbers, facts, citations, and paragraph boundaries
                </div>
              </div>
            ) : !activeVariation ? (
              <div className="flex h-full min-h-[290px] flex-col items-center justify-center text-center text-slate-400 text-sm">
                <Wand2 className="h-9 w-9 text-purple-400/70 mb-3" />
                <p className="font-medium text-slate-200">
                  Your humanized writing will appear here
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  Includes word-level diff comparison, per-paragraph reroll, and
                  factual QA verification.
                </p>
              </div>
            ) : viewTab === 'clean' ? (
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
                {activeVariation.text}
              </div>
            ) : viewTab === 'diff' ? (
              <DiffComparison
                original={inputText}
                rewritten={activeVariation.text}
              />
            ) : (
              <div className="space-y-3">
                {activeVariation.paragraphs.map((para, pIdx) => (
                  <div
                    key={para.index}
                    className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono-code text-sky-300 font-semibold">
                        Block #{pIdx + 1} ({para.type})
                      </span>
                      {para.type !== 'code' && (
                        <button
                          type="button"
                          onClick={() => void handleRerollParagraph(pIdx)}
                          disabled={rerollingParaIdx !== null}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-purple-300 cursor-pointer disabled:opacity-40"
                        >
                          {rerollingParaIdx === pIdx ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                          Reroll Block
                        </button>
                      )}
                    </div>
                    <p className="text-sm leading-relaxed text-slate-100">
                      {para.prefix}
                      {para.rewritten}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {activeVariation && (
            <div className="border-t border-slate-800/80 p-3 space-y-3">
              <QualityDrawer
                quality={activeVariation.quality}
                outputAnalysis={activeVariation.analysis}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 px-1">
                <span>
                  Output: {activeVariation.analysis.wordCount} words ·{' '}
                  {activeVariation.analysis.charCount} chars
                </span>
                {lastMeta && (
                  <span className="font-mono-code">
                    {lastMeta.providerModel} · {(lastMeta.durationMs / 1000).toFixed(1)}s
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Primary Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {linkedArticle && activeVariation ? (
          <button
            type="button"
            onClick={() => void handleApplyToLinkedArticle()}
            disabled={applyingToArticle}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-100 text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {applyingToArticle ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Check className="w-4 h-4" />
            )}
            Apply Humanized Text Back to {linkedArticle.articleNumber}
          </button>
        ) : (
          <div />
        )}

        <button
          type="button"
          onClick={() => void handleHumanize()}
          disabled={!humanizerAiEnabled || isLoading || !inputText.trim()}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-sky-600 hover:brightness-110 text-white text-sm font-bold shadow-lg shadow-purple-900/30 disabled:opacity-50 cursor-pointer"
        >
          {!humanizerAiEnabled ? (
            <>
              <Wand2 className="w-4 h-4" />
              AI Humanizer Stopped (0 Tokens Used)
            </>
          ) : isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Humanizing...
            </>
          ) : (
            <>
              <Wand2 className="w-4 h-4" />
              Humanize Text
            </>
          )}
        </button>
      </div>
    </div>
  );
}
