import { BarChart3, CheckCircle2, FileText, Radio, ShieldCheck } from 'lucide-react';
import type { AppSettings, Article, DashboardStats } from '../../shared/types';

interface AnalyticsViewProps {
  stats: DashboardStats | null;
  articles: Article[];
  settings: AppSettings;
}

export function AnalyticsView({
  stats,
  articles,
  settings,
}: AnalyticsViewProps) {
  const published = articles.filter((a) => a.status === 'published').length;
  const drafts = articles.filter((a) => a.status === 'draft').length;
  const archived = articles.filter((a) => a.status === 'archived').length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-extrabold text-white">
          Newsroom Analytics & Quality Telemetry
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Live compliance metrics across all LifeInvader articles and radio
          broadcasts.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="li-panel rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Editorial Compliance</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-display text-3xl font-extrabold text-emerald-300">
            {stats?.complianceRate ?? 100}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Meets 4-paragraph & {settings.minCharacters}–{settings.maxCharacters}{' '}
            char rules
          </div>
        </div>

        <div className="li-panel rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Avg. Article Length</span>
            <FileText className="w-4 h-4 text-sky-400" />
          </div>
          <div className="font-display text-3xl font-extrabold text-white">
            {stats?.avgCharacterCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Target window: {settings.minCharacters}–{settings.maxCharacters} chars
          </div>
        </div>

        <div className="li-panel rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Avg. Radio Summary Body</span>
            <Radio className="w-4 h-4 text-fuchsia-400" />
          </div>
          <div className="font-display text-3xl font-extrabold text-white">
            {stats?.avgRadioWordCount ?? 0}w
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Target: {settings.radioMinWords}–{settings.radioMaxWords} words
          </div>
        </div>

        <div className="li-panel rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Publish Ratio</span>
            <CheckCircle2 className="w-4 h-4 text-purple-400" />
          </div>
          <div className="font-display text-3xl font-extrabold text-white">
            {articles.length > 0
              ? Math.round((published / articles.length) * 100)
              : 0}
            %
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {published} published · {drafts} drafts · {archived} archived
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="li-panel rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-sky-400" />
            Distribution by Category
          </h2>
          {!stats || stats.categoryBreakdown.length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">
              No category metrics available yet.
            </div>
          ) : (
            <div className="space-y-3">
              {stats.categoryBreakdown.map((item) => {
                const pct =
                  articles.length > 0
                    ? Math.round((item.count / articles.length) * 100)
                    : 0;
                return (
                  <div key={item.category} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-200 font-medium">
                        {item.category}
                      </span>
                      <span className="font-mono-code text-slate-400">
                        {item.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-purple-500 to-sky-400"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="li-panel rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-white">
            Editorial Pipeline Status
          </h2>
          <div className="space-y-3 text-xs">
            {[
              {
                label: 'Published Articles',
                value: published,
                color: 'bg-emerald-500',
              },
              { label: 'Active Drafts', value: drafts, color: 'bg-amber-400' },
              {
                label: 'Archived Articles',
                value: archived,
                color: 'bg-purple-400',
              },
            ].map((row) => {
              const pct =
                articles.length > 0
                  ? Math.round((row.value / articles.length) * 100)
                  : 0;
              return (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-300">{row.label}</span>
                    <span className="font-mono-code text-slate-400">
                      {row.value} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${row.color}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
