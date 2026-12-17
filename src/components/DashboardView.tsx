import { useState, type DragEvent } from 'react';
import {
  Archive,
  ArrowRight,
  Calendar,
  CheckCircle2,
  FileEdit,
  FileText,
  Image as ImageIcon,
  Layers,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import type { Article, AppSettings, DashboardStats } from '../../shared/types';
import { api } from '../lib/api';

interface DashboardViewProps {
  stats: DashboardStats | null;
  settings: AppSettings | null;
  loading: boolean;
  onRefresh: () => void;
  onOpenArticle: (article: Article) => void;
  onNavigateGenerate: () => void;
  onNavigateLibrary: () => void;
  onNavigateSettings: () => void;
}

export function DashboardView({
  stats,
  settings,
  loading,
  onRefresh,
  onOpenArticle,
  onNavigateGenerate,
  onNavigateLibrary,
  onNavigateSettings,
}: DashboardViewProps) {
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickMessage, setQuickMessage] = useState<string | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const aiReady = Boolean(
    settings &&
      ((settings.aiProvider === 'gemini' && settings.hasGeminiKey) ||
        (settings.aiProvider === 'openai' && settings.hasOpenAIKey) ||
        (settings.aiProvider === 'custom' && settings.hasCustomKey))
  );

  async function handleQuickFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setQuickError(null);
    setQuickBusy(true);
    setQuickMessage(`Uploading ${files.length} screenshot(s)...`);

    try {
      const { assets } = await api.media.upload(files);
      setQuickMessage(
        `Analyzing ${assets.length} image(s) independently (1 image = 1 article)...`
      );
      const genRes = await api.articles.generate(
        assets.map((a) => ({ mediaIds: [a.id] }))
      );
      const created = genRes.results.filter((r) => r.ok && r.article);
      const failed = genRes.results.filter((r) => !r.ok);

      onRefresh();
      if (created.length === 1 && created[0].article && failed.length === 0) {
        onOpenArticle(created[0].article);
        return;
      }
      setQuickMessage(
        `Generated ${created.length} separate article(s)${
          failed.length ? ` (${failed.length} failed)` : ''
        }.`
      );
      if (failed.length > 0) {
        setQuickError(failed.map((f) => f.error).join(' | '));
      }
    } catch (err) {
      setQuickMessage(null);
      setQuickError(
        err instanceof Error ? err.message : 'Quick generation failed.'
      );
    } finally {
      setQuickBusy(false);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    void handleQuickFiles(e.dataTransfer.files);
  }

  const statCards = [
    {
      label: 'Total Articles',
      value: stats?.totalArticles ?? 0,
      icon: FileText,
      accent: 'text-sky-400 border-sky-500/30 bg-sky-500/10',
    },
    {
      label: 'Total Drafts',
      value: stats?.totalDrafts ?? 0,
      icon: FileEdit,
      accent: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
    },
    {
      label: 'Published Articles',
      value: stats?.publishedArticles ?? 0,
      icon: CheckCircle2,
      accent: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10',
    },
    {
      label: 'Archived Articles',
      value: stats?.archivedArticles ?? 0,
      icon: Archive,
      accent: 'text-purple-300 border-purple-500/30 bg-purple-500/10',
    },
    {
      label: 'Uploaded Images',
      value: stats?.totalUploadedImages ?? 0,
      icon: ImageIcon,
      accent: 'text-pink-400 border-pink-500/30 bg-pink-500/10',
    },
    {
      label: 'Created This Month',
      value: stats?.articlesThisMonth ?? 0,
      icon: Calendar,
      accent: 'text-indigo-300 border-indigo-500/30 bg-indigo-500/10',
    },
  ];

  const maxCategoryCount = Math.max(
    1,
    ...(stats?.categoryBreakdown.map((c) => c.count) || [1])
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-extrabold tracking-tight text-white">
            Newsroom Command Center
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            LifeInvader editorial overview · Default Reporter:{' '}
            <span className="text-fuchsia-300 font-medium">
              {settings?.defaultReporter || 'Mortal IceBerg'}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {!aiReady && (
            <button
              onClick={onNavigateSettings}
              className="px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-semibold hover:bg-amber-500/25 transition cursor-pointer"
            >
              Configure AI Provider Key
            </button>
          )}
          <button
            onClick={onNavigateGenerate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-sky-600 text-white text-sm font-semibold hover:brightness-110 transition cursor-pointer shadow-lg shadow-purple-900/30"
          >
            <Sparkles className="w-4 h-4" />
            Batch Generate Studio
          </button>
        </div>
      </div>

      {/* Stat Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="li-panel rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-slate-400">
                  {card.label}
                </span>
                <div className={`p-2 rounded-lg border ${card.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="font-display text-2xl font-bold text-white">
                {loading && !stats ? '—' : card.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Upload & Generate + Category Breakdown */}
      <div className="grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 li-panel rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <UploadCloud className="w-5 h-5 text-fuchsia-400" />
                Quick Upload & Instant Generation
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Drop one or multiple GTA 5 / FiveM screenshots. Each screenshot
                generates its own separate article & radio broadcast.
              </p>
            </div>
            <button
              onClick={onNavigateGenerate}
              className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
            >
              Advanced Studio <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-2xl p-8 text-center transition ${
              dragActive
                ? 'border-fuchsia-400 bg-fuchsia-500/10'
                : 'border-purple-500/35 bg-[#060913]/80 hover:border-sky-400/50'
            }`}
          >
            <UploadCloud className="w-10 h-10 text-purple-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-200">
              Drag & drop PNG, JPG, JPEG, or WEBP screenshots here
            </p>
            <p className="text-xs text-slate-400 mt-1 mb-4">
              Core Rule: 10 screenshots = 10 independent articles + 10 radio summaries
            </p>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white cursor-pointer transition">
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/jpg,image/webp"
                className="hidden"
                disabled={quickBusy}
                onChange={(e) => void handleQuickFiles(e.target.files)}
              />
              {quickBusy ? 'Processing...' : 'Select Screenshots'}
            </label>
          </div>

          {quickMessage && (
            <div className="mt-4 p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-200 text-xs">
              {quickMessage}
            </div>
          )}
          {quickError && (
            <div className="mt-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-2">
              <span>{quickError}</span>
              {!aiReady && (
                <button
                  onClick={onNavigateSettings}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 font-semibold shrink-0 cursor-pointer"
                >
                  Open Settings
                </button>
              )}
            </div>
          )}
        </div>

        {/* Category Breakdown */}
        <div className="lg:col-span-2 li-panel rounded-2xl p-6">
          <h2 className="text-base font-bold text-white flex items-center gap-2 mb-4">
            <Layers className="w-5 h-5 text-sky-400" />
            Category Breakdown
          </h2>
          {!stats || stats.categoryBreakdown.length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">
              No articles generated yet. Upload screenshots to populate category
              telemetry.
            </div>
          ) : (
            <div className="space-y-3">
              {stats.categoryBreakdown.map((item) => (
                <div key={item.category}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-200 font-medium">
                      {item.category}
                    </span>
                    <span className="text-slate-400 font-mono-code">
                      {item.count}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 to-sky-400"
                      style={{
                        width: `${Math.round((item.count / maxCategoryCount) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Articles & Recent Activity */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 li-panel rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-white">Recent Articles</h2>
            <button
              onClick={onNavigateLibrary}
              className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {!stats || stats.recentArticles.length === 0 ? (
            <div className="text-sm text-slate-400 py-10 text-center">
              Your recent LifeInvader articles will appear here.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {stats.recentArticles.map((art) => (
                <button
                  key={art.id}
                  onClick={() => onOpenArticle(art)}
                  className="text-left p-3 rounded-xl bg-[#070a15] border border-slate-800 hover:border-purple-500/50 transition flex gap-3 cursor-pointer group"
                >
                  {art.thumbnailUrl ? (
                    <img
                      src={art.thumbnailUrl}
                      alt={art.headline}
                      className="w-20 h-16 object-cover rounded-lg border border-slate-800 shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-16 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-5 h-5 text-slate-600" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono-code text-fuchsia-300">
                        {art.articleNumber}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 uppercase text-[10px]">
                        {art.status}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-100 group-hover:text-sky-300 line-clamp-2 mt-1">
                      {art.headline}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 truncate">
                      {art.category} · {new Date(art.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="li-panel rounded-2xl p-6">
          <h2 className="text-base font-bold text-white mb-4">Recent Activity</h2>
          {!stats || stats.recentActivity.length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">
              No newsroom activity logged yet.
            </div>
          ) : (
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {stats.recentActivity.map((act) => (
                <div
                  key={act.id}
                  className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80 text-xs"
                >
                  <div className="text-slate-200 font-medium">{act.summary}</div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1">
                    <span>{act.actorName}</span>
                    <span>
                      {new Date(act.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
