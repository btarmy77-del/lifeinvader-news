import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  Loader2,
  Radio,
  Redo2,
  RefreshCw,
  Save,
  Sparkles,
  Undo2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  ARTICLE_CATEGORIES,
  type AppSettings,
  type Article,
  type ArticleCategory,
  type ArticleStatus,
  type WritingTone,
} from '../../shared/types';
import {
  buildRadioBroadcast,
  formatFullArticleText,
  validateArticle,
  validateRadioSummary,
} from '../../shared/validation';
import { analyzeText } from '../../shared/humanizer/analyzer';
import { MODE_LIST } from '../../shared/humanizer/modes';
import type {
  HumanizationMode,
  RewritingIntensity,
} from '../../shared/humanizer/types';
import { api } from '../lib/api';
import { ArticlePreviewModal } from './ArticlePreviewPanel';

interface EditorSnapshot {
  headline: string;
  subjectName: string;
  category: ArticleCategory;
  paragraphs: string[];
  reporterName: string;
  status: ArticleStatus;
  radioHeadline: string;
  radioSummaryBody: string;
}

interface ArticleEditorViewProps {
  article: Article;
  settings: AppSettings;
  onBack: () => void;
  onUpdated: (article: Article) => void;
  onOpenHumanizer?: (article: Article) => void;
}

const TONES: WritingTone[] = [
  'Journalistic',
  'Formal',
  'Engaging',
  'Investigative',
  'Concise',
];

export function ArticleEditorView({
  article,
  settings,
  onBack,
  onUpdated,
  onOpenHumanizer,
}: ArticleEditorViewProps) {
  const [form, setForm] = useState<EditorSnapshot>({
    headline: article.headline,
    subjectName: article.subjectName,
    category: article.category,
    paragraphs:
      article.paragraphs.length === 4
        ? [...article.paragraphs]
        : [
            article.paragraphs[0] || '',
            article.paragraphs[1] || '',
            article.paragraphs[2] || '',
            article.paragraphs[3] || '',
          ],
    reporterName: article.reporterName,
    status: article.status,
    radioHeadline: article.radioHeadline || article.headline,
    radioSummaryBody: article.radioSummaryBody,
  });

  const [currentArticle, setCurrentArticle] = useState<Article>(article);
  const [undoStack, setUndoStack] = useState<EditorSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<EditorSnapshot[]>([]);
  const [activeTab, setActiveTab] = useState<'article' | 'radio' | 'preview'>(
    'article'
  );
  const [saveState, setSaveState] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [selectedTone, setSelectedTone] = useState<WritingTone>('Journalistic');
  const [humanizerMode, setHumanizerMode] =
    useState<HumanizationMode>('news');
  const [humanizerIntensity, setHumanizerIntensity] =
    useState<RewritingIntensity>('balanced');
  const [humanizerPolish, setHumanizerPolish] = useState<boolean>(true);
  const [humanizerQaSummary, setHumanizerQaSummary] = useState<string | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const replaceImgRef = useRef<HTMLInputElement | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const isFirstRenderRef = useRef(true);

  useEffect(() => {
    setCurrentArticle(article);
    setForm({
      headline: article.headline,
      subjectName: article.subjectName,
      category: article.category,
      paragraphs:
        article.paragraphs.length === 4
          ? [...article.paragraphs]
          : [
              article.paragraphs[0] || '',
              article.paragraphs[1] || '',
              article.paragraphs[2] || '',
              article.paragraphs[3] || '',
            ],
      reporterName: article.reporterName,
      status: article.status,
      radioHeadline: article.radioHeadline || article.headline,
      radioSummaryBody: article.radioSummaryBody,
    });
    setUndoStack([]);
    setRedoStack([]);
    isFirstRenderRef.current = true;
  }, [article.id]);

  function commitChange(updater: (prev: EditorSnapshot) => EditorSnapshot) {
    setForm((prev) => {
      setUndoStack((u) => [...u.slice(-29), prev]);
      setRedoStack([]);
      return updater(prev);
    });
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, form]);
    setForm(prev);
  }

  function handleRedo() {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, form]);
    setForm(next);
  }

  const articleValidation = useMemo(
    () =>
      validateArticle({
        headline: form.headline,
        paragraphs: form.paragraphs,
        reporterName: form.reporterName,
        minChars: settings.minCharacters,
        maxChars: settings.maxCharacters,
        requiredParagraphs: settings.requiredParagraphs,
      }),
    [form, settings]
  );

  const radioValidation = useMemo(
    () =>
      validateRadioSummary({
        headline: form.radioHeadline,
        summaryBody: form.radioSummaryBody,
        reporterName: form.reporterName,
        introTemplate: settings.radioIntroTemplate,
        creditTemplate: settings.radioCreditTemplate,
        closingTemplate: settings.radioClosingTemplate,
        minWords: settings.radioMinWords,
        maxWords: settings.radioMaxWords,
      }),
    [form, settings]
  );

  async function persistChanges(overrideStatus?: ArticleStatus) {
    setSaveState('saving');
    setSaveError(null);
    try {
      const { article: saved } = await api.articles.update(currentArticle.id, {
        ...form,
        status: overrideStatus ?? form.status,
      });
      setCurrentArticle(saved);
      if (overrideStatus) {
        setForm((f) => ({ ...f, status: overrideStatus }));
      }
      onUpdated(saved);
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      setSaveError(
        err instanceof Error ? err.message : 'Failed to save changes.'
      );
    }
  }

  // Debounced autosave
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      void persistChanges();
    }, 1100);
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, [form]);

  async function handleReplaceImage(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setSaveState('saving');
    try {
      const { assets } = await api.media.upload([fileList[0]]);
      const asset = assets[0];
      const { article: saved } = await api.articles.update(currentArticle.id, {
        imageId: asset.id,
        imageUrl: asset.url,
        thumbnailUrl: asset.thumbnailUrl,
      });
      setCurrentArticle(saved);
      onUpdated(saved);
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      setSaveError(err instanceof Error ? err.message : 'Image replace failed.');
    }
  }

  async function handleRegenerateAll() {
    setAiBusy('Regenerating entire article from image...');
    setSaveError(null);
    try {
      const { article: updated } = await api.articles.regenerate(
        currentArticle.id,
        form.subjectName
      );
      setCurrentArticle(updated);
      commitChange(() => ({
        headline: updated.headline,
        subjectName: updated.subjectName,
        category: updated.category,
        paragraphs: [...updated.paragraphs],
        reporterName: updated.reporterName,
        status: updated.status,
        radioHeadline: updated.radioHeadline,
        radioSummaryBody: updated.radioSummaryBody,
      }));
      onUpdated(updated);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Regeneration failed.');
    } finally {
      setAiBusy(null);
    }
  }

  async function handleAiAssist(
    action:
      | 'improve_grammar'
      | 'rewrite_naturally'
      | 'shorten'
      | 'expand'
      | 'change_tone'
      | 'regenerate_paragraph',
    paragraphIndex?: number
  ) {
    setAiBusy(`Running AI action: ${action.replace(/_/g, ' ')}...`);
    setSaveError(null);
    try {
      const { article: updated } = await api.articles.aiAssist(
        currentArticle.id,
        {
          action,
          tone: selectedTone,
          paragraphIndex,
          headline: form.headline,
          paragraphs: form.paragraphs,
          subjectName: form.subjectName,
        }
      );
      setCurrentArticle(updated);
      commitChange((prev) => ({
        ...prev,
        headline: updated.headline,
        paragraphs: [...updated.paragraphs],
      }));
      onUpdated(updated);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'AI assist failed.');
    } finally {
      setAiBusy(null);
    }
  }

  const humanizerAnalysis = useMemo(
    () => analyzeText(form.paragraphs.join('\n\n')),
    [form.paragraphs]
  );

  async function handleAdvancedHumanize() {
    setAiBusy(
      `Running Advanced AI Humanizer (${humanizerMode} · ${humanizerIntensity})...`
    );
    setSaveError(null);
    setHumanizerQaSummary(null);
    try {
      const res = await api.humanizer.humanizeArticle(currentArticle.id, {
        mode: humanizerMode,
        intensity: humanizerIntensity,
        editorialPolish: humanizerPolish,
        paragraphs: form.paragraphs,
      });
      setCurrentArticle(res.article);
      commitChange((prev) => ({
        ...prev,
        paragraphs: [...res.article.paragraphs],
      }));
      onUpdated(res.article);
      setHumanizerQaSummary(
        `QA Score: ${res.variation.quality.overallScore}% · Variety: ${res.variation.quality.inputBurstiness} → ${res.variation.quality.outputBurstiness} · AI-pattern risk: ${res.variation.quality.inputAiCadence} → ${res.variation.quality.outputAiCadence} · Readability: ${res.variation.analysis.readabilityScore}/100`
      );
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Advanced humanization failed.'
      );
    } finally {
      setAiBusy(null);
    }
  }

  async function handleRegenerateRadio() {
    setAiBusy('Regenerating LifeInvader radio summary...');
    setSaveError(null);
    try {
      await persistChanges();
      const { article: updated } = await api.articles.regenerateRadio(
        currentArticle.id
      );
      setCurrentArticle(updated);
      commitChange((prev) => ({
        ...prev,
        radioHeadline: updated.radioHeadline,
        radioSummaryBody: updated.radioSummaryBody,
      }));
      onUpdated(updated);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Radio regeneration failed.'
      );
    } finally {
      setAiBusy(null);
    }
  }

  async function copyText(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  const fullRadioText = buildRadioBroadcast({
    headline: form.radioHeadline || form.headline,
    summaryBody: form.radioSummaryBody,
    reporterName: form.reporterName,
    introTemplate: settings.radioIntroTemplate,
    creditTemplate: settings.radioCreditTemplate,
    closingTemplate: settings.radioClosingTemplate,
    markdown: false,
  });

  const livePreviewArticle: Article = {
    ...currentArticle,
    ...form,
  };

  return (
    <div className="space-y-5">
      <input
        ref={replaceImgRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp"
        className="hidden"
        onChange={(e) => void handleReplaceImage(e.target.files)}
      />

      {/* Top Toolbar */}
      <div className="li-panel rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono-code font-bold text-fuchsia-300">
                {currentArticle.articleNumber}
              </span>
              <span className="text-slate-500">·</span>
              <span className="text-slate-400">
                Created {new Date(currentArticle.createdAt).toLocaleDateString()}
              </span>
              <span className="text-slate-500">·</span>
              <span className="text-slate-400">
                Updated{' '}
                {new Date(currentArticle.updatedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <h1 className="text-base md:text-lg font-bold text-white truncate">
              {form.headline || 'Untitled Article'}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 mr-1">
            <button
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo"
              className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo"
              className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          <select
            value={form.status}
            onChange={(e) => {
              const nextStatus = e.target.value as ArticleStatus;
              void persistChanges(nextStatus);
            }}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-100 focus:outline-none focus:border-purple-500"
          >
            <option value="draft">Status: Draft</option>
            <option value="published">Status: Published</option>
            <option value="archived">Status: Archived</option>
          </select>

          <button
            onClick={() => void persistChanges()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white cursor-pointer"
          >
            {saveState === 'saving' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <Save className="w-3.5 h-3.5 text-sky-400" />
            )}
            {saveState === 'saving'
              ? 'Saving...'
              : saveState === 'saved'
              ? 'Autosaved'
              : 'Save'}
          </button>

          <button
            onClick={() => setActiveTab('preview')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-sky-600 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview & Export
          </button>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setActiveTab('article')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
            activeTab === 'article'
              ? 'bg-purple-600/30 border border-purple-400/50 text-white'
              : 'bg-slate-900/80 border border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          Full Newspaper Article Editor
        </button>
        <button
          onClick={() => setActiveTab('radio')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
            activeTab === 'radio'
              ? 'bg-sky-600/30 border border-sky-400/50 text-white'
              : 'bg-slate-900/80 border border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          Radio Summary Editor (Body: {radioValidation.summaryBodyWordCount} /{' '}
          {settings.radioMinWords}–{settings.radioMaxWords} words)
        </button>
        <button
          onClick={() => setActiveTab('preview')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
            activeTab === 'preview'
              ? 'bg-fuchsia-600/30 border border-fuchsia-400/50 text-white'
              : 'bg-slate-900/80 border border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          Newspaper & Broadcast Preview
        </button>
      </div>

      {currentArticle.identificationWarning && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Identification Notice: </span>
            {currentArticle.identificationWarning}
          </div>
        </div>
      )}

      {saveError && (
        <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
          {saveError}
        </div>
      )}

      {aiBusy && (
        <div className="p-3.5 rounded-xl bg-sky-500/15 border border-sky-400/40 text-sky-200 text-xs flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{aiBusy}</span>
        </div>
      )}

      {/* TAB 1: FULL ARTICLE EDITOR */}
      {activeTab === 'article' && (
        <div className="grid xl:grid-cols-3 gap-6">
          {/* Left 2 columns: Metadata + 4 Paragraph Editors */}
          <div className="xl:col-span-2 space-y-5">
            <div className="li-panel rounded-2xl p-5 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Identified Subject / Business
                  </label>
                  <input
                    type="text"
                    value={form.subjectName}
                    onChange={(e) =>
                      commitChange((p) => ({ ...p, subjectName: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Article Category
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      commitChange((p) => ({
                        ...p,
                        category: e.target.value as ArticleCategory,
                      }))
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-purple-500"
                  >
                    {ARTICLE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Article Headline
                </label>
                <input
                  type="text"
                  value={form.headline}
                  onChange={(e) =>
                    commitChange((p) => ({ ...p, headline: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-base font-bold text-white focus:outline-none focus:border-fuchsia-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Reporter Credit (Appended Automatically)
                </label>
                <input
                  type="text"
                  value={form.reporterName}
                  onChange={(e) =>
                    commitChange((p) => ({ ...p, reporterName: e.target.value }))
                  }
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-fuchsia-200 focus:outline-none focus:border-purple-500"
                />
                <div className="text-[11px] text-slate-500 mt-1">
                  Renders as: Reported By: {form.reporterName || 'Mortal IceBerg'}
                </div>
              </div>
            </div>

            {/* AI Editorial Assist Toolbar */}
            <div className="li-panel rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Wand2 className="w-4 h-4 text-fuchsia-400" />
                  AI Editorial Tools
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedTone}
                    onChange={(e) => setSelectedTone(e.target.value as WritingTone)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
                  >
                    {TONES.map((t) => (
                      <option key={t} value={t}>
                        Tone: {t}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => void handleAiAssist('change_tone')}
                    disabled={Boolean(aiBusy)}
                    className="px-3 py-1.5 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/40 text-xs font-semibold text-purple-200 cursor-pointer disabled:opacity-50"
                  >
                    Apply Tone
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => void handleRegenerateAll()}
                  disabled={Boolean(aiBusy) || !currentArticle.imageId}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-fuchsia-600/20 hover:bg-fuchsia-600/35 border border-fuchsia-400/40 text-xs font-semibold text-fuchsia-200 cursor-pointer disabled:opacity-40"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Regenerate Entire Article
                </button>
                <button
                  onClick={() => void handleAiAssist('improve_grammar')}
                  disabled={Boolean(aiBusy)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  Improve Grammar
                </button>
                <button
                  onClick={() => void handleAiAssist('rewrite_naturally')}
                  disabled={Boolean(aiBusy)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  Rewrite Naturally
                </button>
                <button
                  onClick={() => void handleAiAssist('shorten')}
                  disabled={Boolean(aiBusy)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  Shorten
                </button>
                <button
                  onClick={() => void handleAiAssist('expand')}
                  disabled={Boolean(aiBusy)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  Expand
                </button>
              </div>

              {/* Advanced AI Humanizer Integration */}
              <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-sky-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                    Advanced AI Humanizer
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                      Variety: {humanizerAnalysis.burstinessScore}/100
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                      AI-pattern risk: {humanizerAnalysis.aiCadenceScore}/100
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                      Readability: {humanizerAnalysis.readabilityScore}/100
                    </span>
                    {humanizerAnalysis.clicheMatches.length > 0 && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300">
                        {humanizerAnalysis.clicheMatches.length} AI cliché(s)
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={humanizerMode}
                    onChange={(e) =>
                      setHumanizerMode(e.target.value as HumanizationMode)
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
                  >
                    {MODE_LIST.filter((m) => m.id !== 'custom').map((m) => (
                      <option key={m.id} value={m.id}>
                        Mode: {m.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={humanizerIntensity}
                    onChange={(e) =>
                      setHumanizerIntensity(e.target.value as RewritingIntensity)
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
                  >
                    <option value="light">Intensity: Light</option>
                    <option value="balanced">Intensity: Balanced</option>
                    <option value="deep">Intensity: Deep</option>
                  </select>

                  <label className="inline-flex items-center gap-1.5 px-2 py-1 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={humanizerPolish}
                      onChange={(e) => setHumanizerPolish(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-900 accent-fuchsia-500"
                    />
                    2-Pass Polish
                  </label>

                  <button
                    onClick={() => void handleAdvancedHumanize()}
                    disabled={Boolean(aiBusy)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-purple-600 hover:brightness-110 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Humanize 4 Paragraphs
                  </button>

                  {onOpenHumanizer && (
                    <button
                      onClick={() => onOpenHumanizer(livePreviewArticle)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-sky-300 cursor-pointer"
                    >
                      Open in Humanizer Studio
                    </button>
                  )}
                </div>

                {humanizerQaSummary && (
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-[11px] text-emerald-200">
                    {humanizerQaSummary}
                  </div>
                )}
              </div>
            </div>

            {/* 4 Paragraphs */}
            <div className="space-y-4">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="li-panel rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-sky-300">
                      Paragraph {idx + 1} of 4
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] font-mono-code text-slate-400">
                        {(form.paragraphs[idx] || '').length} chars
                      </span>
                      <button
                        onClick={() =>
                          void handleAiAssist('regenerate_paragraph', idx)
                        }
                        disabled={Boolean(aiBusy)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-purple-300 cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-3 h-3" />
                        Regenerate P{idx + 1}
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={form.paragraphs[idx] || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      commitChange((prev) => {
                        const nextParas = [...prev.paragraphs];
                        nextParas[idx] = val;
                        return { ...prev, paragraphs: nextParas };
                      });
                    }}
                    className="w-full p-3 rounded-xl bg-slate-950/90 border border-slate-800 text-sm leading-relaxed text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Right column: Screenshot + Live Validation + Copy */}
          <div className="space-y-5">
            <div className="li-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">
                  Featured Screenshot
                </span>
                <button
                  onClick={() => replaceImgRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-sky-300 cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  Replace Image
                </button>
              </div>
              {currentArticle.imageUrl ? (
                <img
                  src={currentArticle.imageUrl}
                  alt={form.headline}
                  className="w-full rounded-xl border border-slate-800 object-cover aspect-video"
                />
              ) : (
                <div className="aspect-video rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center text-xs text-slate-500">
                  No screenshot attached
                </div>
              )}
              {currentArticle.aiAnalysisNotes && (
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] text-slate-400">
                  <div className="font-semibold text-slate-300 mb-1">
                    AI Vision Notes
                  </div>
                  {currentArticle.aiAnalysisNotes}
                </div>
              )}
            </div>

            {/* Live Validation Card */}
            <div className="li-panel rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">
                  Editorial Validation
                </h3>
                {articleValidation.isValid ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Compliant
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[11px] font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Needs Fix
                  </span>
                )}
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">4-Paragraph Characters</span>
                  <span
                    className={`font-mono-code font-bold ${
                      articleValidation.characterCount >= settings.minCharacters &&
                      articleValidation.characterCount <= settings.maxCharacters
                        ? 'text-emerald-300'
                        : 'text-rose-300'
                    }`}
                  >
                    {articleValidation.characterCount} / {settings.minCharacters}–
                    {settings.maxCharacters}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      articleValidation.characterCount >= settings.minCharacters &&
                      articleValidation.characterCount <= settings.maxCharacters
                        ? 'bg-emerald-500'
                        : 'bg-rose-500'
                    }`}
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (articleValidation.characterCount /
                            settings.maxCharacters) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
                <div className="flex justify-between pt-1">
                  <span className="text-slate-400">Paragraph Count</span>
                  <span
                    className={`font-mono-code font-bold ${
                      articleValidation.paragraphCount ===
                      settings.requiredParagraphs
                        ? 'text-emerald-300'
                        : 'text-rose-300'
                    }`}
                  >
                    {articleValidation.paragraphCount} /{' '}
                    {settings.requiredParagraphs}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">
                    Total incl. Reporter Credit
                  </span>
                  <span className="font-mono-code text-slate-300">
                    {articleValidation.totalWithCreditCount} chars
                  </span>
                </div>
              </div>

              {articleValidation.errors.length > 0 && (
                <ul className="space-y-1.5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-200">
                  {articleValidation.errors.map((err) => (
                    <li key={err}>• {err}</li>
                  ))}
                </ul>
              )}

              <button
                onClick={() =>
                  void copyText(
                    'article',
                    formatFullArticleText(
                      form.headline,
                      form.paragraphs,
                      form.reporterName
                    )
                  )
                }
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {copiedKey === 'article' ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    Copied Full Article
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-sky-400" />
                    Copy Full Article
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: RADIO SUMMARY EDITOR */}
      {activeTab === 'radio' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="li-panel rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Radio className="w-5 h-5 text-sky-400" />
                  LifeInvader Radio Summary Editor
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Editing this radio script never alters the full newspaper
                  article.
                </p>
              </div>
              <button
                onClick={() => void handleRegenerateRadio()}
                disabled={Boolean(aiBusy)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-semibold text-sky-200 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Regenerate Summary
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
                Official Greeting (Locked Template)
              </div>
              {settings.radioIntroTemplate}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Radio Broadcast Headline
              </label>
              <input
                type="text"
                value={form.radioHeadline}
                onChange={(e) =>
                  commitChange((p) => ({ ...p, radioHeadline: e.target.value }))
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm font-bold text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label className="font-medium text-slate-400">
                  Broadcast Summary Body
                </label>
                <span className="font-mono-code text-slate-400">
                  Body: {radioValidation.summaryBodyWordCount} /{' '}
                  {settings.radioMinWords}–{settings.radioMaxWords} words
                </span>
              </div>
              <textarea
                rows={5}
                value={form.radioSummaryBody}
                onChange={(e) =>
                  commitChange((p) => ({
                    ...p,
                    radioSummaryBody: e.target.value,
                  }))
                }
                className="w-full p-3.5 rounded-xl bg-slate-900 border border-slate-800 text-sm leading-relaxed text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-2">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                  Credit & Official Closing (Locked Template)
                </span>
                {settings.radioCreditTemplate.replace(
                  /\{\{reporter\}\}/g,
                  form.reporterName || settings.defaultReporter
                )}
              </div>
              <div>{settings.radioClosingTemplate}</div>
            </div>
          </div>

          <div className="li-panel rounded-2xl p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">
                  Live Broadcast Script & Word Counter
                </h3>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-mono-code font-bold ${
                    radioValidation.isValid
                      ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                      : 'bg-rose-500/15 border border-rose-500/40 text-rose-300'
                  }`}
                >
                  Body: {radioValidation.summaryBodyWordCount} /{' '}
                  {settings.radioMinWords}–{settings.radioMaxWords}w · Total:{' '}
                  {radioValidation.totalWordCount}w
                </span>
              </div>

              {radioValidation.errors.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 space-y-1">
                  {radioValidation.errors.map((err) => (
                    <div key={err}>• {err}</div>
                  ))}
                </div>
              )}

              <div className="p-5 rounded-2xl bg-[#060914] border border-sky-500/35 text-sm leading-relaxed text-slate-100 whitespace-pre-line font-medium">
                {fullRadioText}
              </div>
            </div>

            <button
              onClick={() => void copyText('radio', fullRadioText)}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-sky-600 to-purple-600 hover:brightness-110 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {copiedKey === 'radio' ? (
                <>
                  <Check className="w-4 h-4" />
                  Copied Radio Broadcast!
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copy Official Radio Summary
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: NEWSPAPER & RADIO PREVIEW */}
      {activeTab === 'preview' && (
        <ArticlePreviewModal
          article={livePreviewArticle}
          settings={settings}
          embedded
        />
      )}
    </div>
  );
}
