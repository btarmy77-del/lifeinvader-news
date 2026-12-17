import { useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FilePlus2,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { AppSettings, Article, MediaAsset } from '../../shared/types';
import { api, ApiError } from '../lib/api';

interface StagedImage {
  localId: string;
  file?: File;
  previewUrl: string;
  asset?: MediaAsset;
  subjectHint: string;
  selectedForGroup: boolean;
  status: 'pending' | 'uploading' | 'ready' | 'generating' | 'done' | 'error';
  error?: string;
  generatedArticle?: Article;
}

interface GenerateArticleViewProps {
  settings: AppSettings | null;
  onArticleCreated: (article: Article) => void;
  onOpenArticle: (article: Article) => void;
  onNavigateSettings: () => void;
}

export function GenerateArticleView({
  settings,
  onArticleCreated,
  onOpenArticle,
  onNavigateSettings,
}: GenerateArticleViewProps) {
  const [staged, setStaged] = useState<StagedImage[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [needsConfig, setNeedsConfig] = useState(false);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetIdRef = useRef<string | null>(null);

  const aiReady = Boolean(
    settings &&
      ((settings.aiProvider === 'gemini' && settings.hasGeminiKey) ||
        (settings.aiProvider === 'openai' && settings.hasOpenAIKey) ||
        (settings.aiProvider === 'custom' && settings.hasCustomKey))
  );

  async function stageAndUploadFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setGlobalError(null);

    const files = Array.from(fileList);
    const validFiles = files.filter((f) =>
      ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(
        f.type.toLowerCase()
      )
    );
    if (validFiles.length < files.length) {
      setGlobalError(
        'Some files were skipped. Supported formats: PNG, JPG, JPEG, WEBP.'
      );
    }
    if (validFiles.length === 0) return;

    const newItems: StagedImage[] = validFiles.map((file) => ({
      localId: crypto.randomUUID(),
      file,
      previewUrl: URL.createObjectURL(file),
      subjectHint: '',
      selectedForGroup: false,
      status: 'uploading',
    }));

    setStaged((prev) => [...prev, ...newItems]);
    setUploadProgress(0);

    try {
      const { assets } = await api.media.upload(validFiles, (pct) => {
        setUploadProgress(pct);
      });

      setStaged((prev) =>
        prev.map((item) => {
          const idx = newItems.findIndex((n) => n.localId === item.localId);
          if (idx === -1) return item;
          const asset = assets[idx];
          return asset
            ? {
                ...item,
                asset,
                previewUrl: asset.url,
                status: 'ready',
              }
            : { ...item, status: 'error', error: 'Upload mapping error.' };
        })
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setGlobalError(msg);
      setStaged((prev) =>
        prev.map((item) =>
          newItems.some((n) => n.localId === item.localId)
            ? { ...item, status: 'error', error: msg }
            : item
        )
      );
    } finally {
      setUploadProgress(null);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    void stageAndUploadFiles(e.dataTransfer.files);
  }

  function removeItem(localId: string) {
    setStaged((prev) => prev.filter((item) => item.localId !== localId));
  }

  function triggerReplace(localId: string) {
    replaceTargetIdRef.current = localId;
    replaceInputRef.current?.click();
  }

  async function handleReplaceSelected(fileList: FileList | null) {
    const targetId = replaceTargetIdRef.current;
    if (!targetId || !fileList || fileList.length === 0) return;
    const file = fileList[0];
    setStaged((prev) =>
      prev.map((item) =>
        item.localId === targetId
          ? {
              ...item,
              status: 'uploading',
              error: undefined,
              previewUrl: URL.createObjectURL(file),
            }
          : item
      )
    );
    try {
      const { assets } = await api.media.upload([file]);
      const asset = assets[0];
      setStaged((prev) =>
        prev.map((item) =>
          item.localId === targetId
            ? { ...item, asset, previewUrl: asset.url, status: 'ready' }
            : item
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Replace failed.';
      setStaged((prev) =>
        prev.map((item) =>
          item.localId === targetId
            ? { ...item, status: 'error', error: msg }
            : item
        )
      );
    }
  }

  async function generateAllIndependent() {
    const readyItems = staged.filter((s) => s.asset && s.status !== 'done');
    if (readyItems.length === 0) return;

    setGlobalError(null);
    setNeedsConfig(false);
    setIsGenerating(true);

    setStaged((prev) =>
      prev.map((s) =>
        readyItems.some((r) => r.localId === s.localId)
          ? { ...s, status: 'generating', error: undefined }
          : s
      )
    );

    try {
      // ONE IMAGE = ONE SEPARATE ARTICLE
      const payload = readyItems.map((item) => ({
        mediaIds: [item.asset!.id],
        subjectHint: item.subjectHint.trim() || undefined,
        isExplicitGroup: false,
      }));

      const { results } = await api.articles.generate(payload);

      setStaged((prev) =>
        prev.map((item) => {
          const idx = readyItems.findIndex((r) => r.localId === item.localId);
          if (idx === -1) return item;
          const res = results[idx];
          if (res?.ok && res.article) {
            onArticleCreated(res.article);
            return {
              ...item,
              status: 'done',
              generatedArticle: res.article,
            };
          }
          return {
            ...item,
            status: 'error',
            error: res?.error || 'Generation failed.',
          };
        })
      );
    } catch (err) {
      if (err instanceof ApiError && err.needsConfiguration) {
        setNeedsConfig(true);
      }
      const msg =
        err instanceof Error ? err.message : 'Failed to generate articles.';
      setGlobalError(msg);
      setStaged((prev) =>
        prev.map((s) =>
          s.status === 'generating' ? { ...s, status: 'ready' } : s
        )
      );
    } finally {
      setIsGenerating(false);
    }
  }

  async function generateExplicitGroup() {
    const selected = staged.filter((s) => s.selectedForGroup && s.asset);
    if (selected.length < 2) return;

    setGlobalError(null);
    setNeedsConfig(false);
    setIsGenerating(true);

    setStaged((prev) =>
      prev.map((s) =>
        selected.some((sel) => sel.localId === s.localId)
          ? { ...s, status: 'generating', error: undefined }
          : s
      )
    );

    try {
      const combinedHint = selected
        .map((s) => s.subjectHint.trim())
        .filter(Boolean)
        .join('; ');
      const { results } = await api.articles.generate([
        {
          mediaIds: selected.map((s) => s.asset!.id),
          subjectHint: combinedHint || undefined,
          isExplicitGroup: true,
        },
      ]);
      const first = results[0];
      if (first?.ok && first.article) {
        onArticleCreated(first.article);
        setStaged((prev) =>
          prev.map((s) =>
            selected.some((sel) => sel.localId === s.localId)
              ? {
                  ...s,
                  status: 'done',
                  selectedForGroup: false,
                  generatedArticle: first.article,
                }
              : s
          )
        );
      } else {
        throw new Error(first?.error || 'Grouped generation failed.');
      }
    } catch (err) {
      if (err instanceof ApiError && err.needsConfiguration) {
        setNeedsConfig(true);
      }
      setGlobalError(
        err instanceof Error ? err.message : 'Grouped generation failed.'
      );
      setStaged((prev) =>
        prev.map((s) =>
          s.status === 'generating' ? { ...s, status: 'ready' } : s
        )
      );
    } finally {
      setIsGenerating(false);
    }
  }

  async function createManualFromItem(item: StagedImage) {
    try {
      const { article } = await api.articles.createManual({
        mediaId: item.asset?.id,
        subjectName: item.subjectHint.trim() || undefined,
      });
      onArticleCreated(article);
      onOpenArticle(article);
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'Failed to create manual draft.'
      );
    }
  }

  const readyCount = staged.filter((s) => s.asset && s.status !== 'done').length;
  const selectedGroupCount = staged.filter(
    (s) => s.selectedForGroup && s.asset
  ).length;

  return (
    <div className="space-y-6">
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp"
        className="hidden"
        onChange={(e) => void handleReplaceSelected(e.target.files)}
      />

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-extrabold text-white">
            Generate Articles from Screenshots
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Each uploaded GTA 5 / FiveM screenshot is analyzed independently to
            produce its own four-paragraph article and radio summary.
          </p>
        </div>

        <button
          onClick={async () => {
            const { article } = await api.articles.createManual({});
            onArticleCreated(article);
            onOpenArticle(article);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
        >
          <FilePlus2 className="w-4 h-4 text-sky-400" />
          New Blank Manual Article
        </button>
      </div>

      {!aiReady && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-100">
              <div className="font-semibold text-sm">
                AI Vision Provider Not Configured
              </div>
              <p className="text-amber-200/80 mt-0.5">
                Configure a Google Gemini, OpenAI, or compatible vision API key
                in Settings (or <code className="font-mono-code">.env</code>) to
                enable automated screenshot analysis. You can still upload
                images and draft articles manually.
              </p>
            </div>
          </div>
          <button
            onClick={onNavigateSettings}
            className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 transition shrink-0 cursor-pointer"
          >
            Configure AI Key
          </button>
        </div>
      )}

      {/* Upload Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`li-panel rounded-2xl p-8 md:p-10 text-center border-2 border-dashed transition ${
          dragActive
            ? 'border-fuchsia-400 bg-fuchsia-500/10'
            : 'border-purple-500/40 hover:border-sky-400/60'
        }`}
      >
        <UploadCloud className="w-12 h-12 text-fuchsia-400 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-white">
          Drop Multiple Screenshots Here
        </h2>
        <p className="text-xs text-slate-400 mt-1 max-w-xl mx-auto">
          Supports PNG, JPG, JPEG, WEBP (large batches supported). Uploading 10
          different storefronts creates 10 separate articles — never merged
          unless you explicitly group them below.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-sky-600 text-white text-sm font-semibold hover:brightness-110 cursor-pointer transition shadow-lg shadow-purple-900/30">
            <input
              type="file"
              multiple
              accept="image/png,image/jpeg,image/jpg,image/webp"
              className="hidden"
              onChange={(e) => void stageAndUploadFiles(e.target.files)}
            />
            Select Screenshots
          </label>

          {staged.length > 0 && (
            <button
              onClick={() => setStaged([])}
              disabled={isGenerating}
              className="px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition cursor-pointer"
            >
              Clear Queue ({staged.length})
            </button>
          )}
        </div>

        {uploadProgress !== null && (
          <div className="max-w-md mx-auto mt-5">
            <div className="flex justify-between text-xs text-sky-300 mb-1">
              <span>Uploading & optimizing screenshots...</span>
              <span className="font-mono-code">{uploadProgress}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-fuchsia-500 to-sky-400 transition-all"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {globalError && (
        <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-3">
          <span>{globalError}</span>
          {needsConfig && (
            <button
              onClick={onNavigateSettings}
              className="px-3 py-1.5 rounded-lg bg-rose-500/30 hover:bg-rose-500/45 font-semibold shrink-0 cursor-pointer"
            >
              Open Settings
            </button>
          )}
        </div>
      )}

      {/* Batch Action Bar */}
      {staged.length > 0 && (
        <div className="li-panel rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-300">
            <span className="font-bold text-white">{staged.length}</span>{' '}
            screenshot(s) queued ·{' '}
            <span className="text-sky-300 font-semibold">
              {readyCount} ready for independent generation
            </span>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {selectedGroupCount >= 2 && (
              <button
                onClick={() => void generateExplicitGroup()}
                disabled={isGenerating}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-500/20 border border-sky-400/50 text-sky-200 text-xs font-semibold hover:bg-sky-500/30 transition disabled:opacity-50 cursor-pointer"
              >
                <Layers className="w-4 h-4" />
                Combine {selectedGroupCount} Selected into 1 Subject
              </button>
            )}
            <button
              onClick={() => void generateAllIndependent()}
              disabled={isGenerating || readyCount === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-sky-600 text-white text-sm font-semibold hover:brightness-110 transition disabled:opacity-50 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Analyzing & Writing...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Generate {readyCount} Separate Article
                  {readyCount === 1 ? '' : 's'}
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Staged Image Grid */}
      {staged.length > 0 && (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
          {staged.map((item, idx) => (
            <div
              key={item.localId}
              className="li-panel rounded-2xl overflow-hidden flex flex-col"
            >
              <div className="relative aspect-video bg-slate-950">
                <img
                  src={item.previewUrl}
                  alt={`Screenshot ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-2.5 left-2.5 flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-black/75 backdrop-blur border border-purple-500/40 text-[11px] font-mono-code text-white">
                    #{idx + 1} · Independent
                  </span>
                </div>
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                  <button
                    onClick={() => triggerReplace(item.localId)}
                    title="Replace image"
                    disabled={item.status === 'generating'}
                    className="p-1.5 rounded-lg bg-black/75 hover:bg-slate-800 text-slate-200 border border-slate-700 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => removeItem(item.localId)}
                    title="Remove image"
                    disabled={item.status === 'generating'}
                    className="p-1.5 rounded-lg bg-black/75 hover:bg-rose-900/80 text-rose-300 border border-slate-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400 truncate">
                      {item.asset?.originalName || item.file?.name || 'Screenshot'}
                    </span>
                    <span
                      className={`font-semibold shrink-0 ${
                        item.status === 'done'
                          ? 'text-emerald-400'
                          : item.status === 'error'
                          ? 'text-rose-400'
                          : item.status === 'generating'
                          ? 'text-sky-300'
                          : 'text-slate-300'
                      }`}
                    >
                      {item.status === 'uploading' && 'Uploading...'}
                      {item.status === 'ready' && 'Ready'}
                      {item.status === 'generating' && 'Analyzing...'}
                      {item.status === 'done' && 'Article Created'}
                      {item.status === 'error' && 'Error'}
                    </span>
                  </div>

                  <input
                    type="text"
                    value={item.subjectHint}
                    disabled={item.status === 'done' || item.status === 'generating'}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStaged((prev) =>
                        prev.map((s) =>
                          s.localId === item.localId
                            ? { ...s, subjectHint: val }
                            : s
                        )
                      );
                    }}
                    placeholder="Optional subject hint (e.g. Vinylism Record Store)"
                    className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
                  />

                  {item.status !== 'done' && item.asset && (
                    <label className="flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={item.selectedForGroup}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setStaged((prev) =>
                            prev.map((s) =>
                              s.localId === item.localId
                                ? { ...s, selectedForGroup: checked }
                                : s
                            )
                          );
                        }}
                        className="rounded border-slate-700 bg-slate-900 text-fuchsia-500"
                      />
                      Explicitly group with other selected images (same subject)
                    </label>
                  )}

                  {item.error && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-200">
                      {item.error}
                    </div>
                  )}
                </div>

                {item.generatedArticle ? (
                  <div className="pt-2 border-t border-slate-800/80 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs text-emerald-300 font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span className="font-mono-code">
                        {item.generatedArticle.articleNumber}
                      </span>
                      <span className="truncate text-slate-200">
                        · {item.generatedArticle.headline}
                      </span>
                    </div>
                    <button
                      onClick={() => onOpenArticle(item.generatedArticle!)}
                      className="w-full py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-xs font-semibold transition cursor-pointer"
                    >
                      Open in Editor & Preview
                    </button>
                  </div>
                ) : (
                  item.asset && (
                    <button
                      onClick={() => void createManualFromItem(item)}
                      disabled={isGenerating}
                      className="w-full py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-[11px] font-medium transition cursor-pointer"
                    >
                      Draft Manually Without AI
                    </button>
                  )
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
