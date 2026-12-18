import { useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Loader2,
  Radio,
  RefreshCw,
  Save,
  Search,
} from 'lucide-react';
import type { AppSettings, Article } from '../../shared/types';
import {
  buildRadioBroadcast,
  validateRadioSummary,
} from '../../shared/validation';
import { api } from '../lib/api';

interface RadioSummariesViewProps {
  articles: Article[];
  settings: AppSettings;
  onUpdated: (article: Article) => void;
  onOpenEditor: (article: Article) => void;
}

export function RadioSummariesView({
  articles,
  settings,
  onUpdated,
  onOpenEditor,
}: RadioSummariesViewProps) {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftHeadline, setDraftHeadline] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftLink, setDraftLink] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = articles.filter((a) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      a.articleNumber.toLowerCase().includes(q) ||
      a.headline.toLowerCase().includes(q) ||
      a.radioHeadline.toLowerCase().includes(q) ||
      a.radioSummaryBody.toLowerCase().includes(q) ||
      a.radioLink.toLowerCase().includes(q)
    );
  });

  function startEdit(art: Article) {
    setEditingId(art.id);
    setDraftHeadline(art.radioHeadline || art.headline);
    setDraftBody(art.radioSummaryBody);
    setDraftLink(art.radioLink || '');
    setError(null);
  }

  async function saveEdit(art: Article) {
    setBusyId(art.id);
    setError(null);
    try {
      const { article: saved } = await api.articles.update(art.id, {
        radioHeadline: draftHeadline,
        radioSummaryBody: draftBody,
        radioLink: draftLink,
      });
      onUpdated(saved);
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save summary.');
    } finally {
      setBusyId(null);
    }
  }

  async function regenerate(art: Article) {
    setBusyId(art.id);
    setError(null);
    try {
      const { article: updated } = await api.articles.regenerateRadio(art.id);
      onUpdated(updated);
      if (editingId === art.id) {
        setDraftHeadline(updated.radioHeadline);
        setDraftBody(updated.radioSummaryBody);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Radio regeneration failed.'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function copyBroadcast(art: Article) {
    const text = buildRadioBroadcast({
      headline: art.radioHeadline || art.headline,
      summaryBody: art.radioSummaryBody,
      reporterName: art.reporterName,
      radioLink: art.radioLink,
      introTemplate: settings.radioIntroTemplate,
      creditTemplate: settings.radioCreditTemplate,
      closingTemplate: settings.radioClosingTemplate,
      markdown: false,
    });
    await navigator.clipboard.writeText(text);
    setCopiedId(art.id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-extrabold text-white">
            Radio Broadcast Summaries
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Official LifeInvader radio scripts (summary body:{' '}
            {settings.radioMinWords}–{settings.radioMaxWords} words). Edits here
            never modify full newspaper articles.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter radio scripts..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-500"
          />
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
          {error}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="li-panel rounded-2xl p-12 text-center text-sm text-slate-400">
          No radio summaries found. Generate articles from screenshots first.
        </div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-5">
          {filtered.map((art) => {
            const isEditing = editingId === art.id;
            const headline = isEditing
              ? draftHeadline
              : art.radioHeadline || art.headline;
            const summaryBody = isEditing ? draftBody : art.radioSummaryBody;
            const check = validateRadioSummary({
              headline,
              summaryBody,
              reporterName: art.reporterName,
              introTemplate: settings.radioIntroTemplate,
              creditTemplate: settings.radioCreditTemplate,
              closingTemplate: settings.radioClosingTemplate,
              minWords: settings.radioMinWords,
              maxWords: settings.radioMaxWords,
            });
            const formatted = buildRadioBroadcast({
              headline,
              summaryBody,
              reporterName: art.reporterName,
              radioLink: isEditing ? draftLink : art.radioLink,
              introTemplate: settings.radioIntroTemplate,
              creditTemplate: settings.radioCreditTemplate,
              closingTemplate: settings.radioClosingTemplate,
              markdown: false,
            });

            return (
              <div
                key={art.id}
                className="li-panel rounded-2xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Radio className="w-4 h-4 text-sky-400" />
                      <span className="font-mono-code text-xs font-bold text-fuchsia-300">
                        {art.articleNumber}
                      </span>
                      <span className="text-xs text-slate-400">
                        · {art.category}
                      </span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono-code font-bold ${
                        check.isValid
                          ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                          : 'bg-rose-500/15 border border-rose-500/35 text-rose-300'
                      }`}
                    >
                      Body: {check.summaryBodyWordCount} /{' '}
                      {settings.radioMinWords}–{settings.radioMaxWords}w
                    </span>
                  </div>

                  {isEditing ? (
                    <div className="space-y-3">
                      <input
                        type="text"
                        value={draftHeadline}
                        onChange={(e) => setDraftHeadline(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm font-bold text-white"
                      />
                      <textarea
                        rows={4}
                        value={draftBody}
                        onChange={(e) => setDraftBody(e.target.value)}
                        className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 text-xs leading-relaxed text-slate-100"
                      />
                      <div>
                        <label className="text-[11px] font-medium text-slate-400 block mb-1">
                          Article Link (Optional)
                        </label>
                        <input
                          type="url"
                          value={draftLink}
                          onChange={(e) => setDraftLink(e.target.value)}
                          placeholder="https://lifeinvader.ls/articles/..."
                          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-sky-300 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-[#060914] border border-slate-800 text-xs leading-relaxed text-slate-200 whitespace-pre-line">
                      {formatted}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                  {isEditing ? (
                    <>
                      <button
                        onClick={() => void saveEdit(art)}
                        disabled={busyId === art.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/40 text-xs font-semibold text-emerald-200 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save Summary
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => startEdit(art)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit Inline
                    </button>
                  )}

                  <button
                    onClick={() => void regenerate(art)}
                    disabled={busyId === art.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-400/40 text-xs text-sky-200 cursor-pointer disabled:opacity-50"
                  >
                    {busyId === art.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Regenerate
                  </button>

                  <button
                    onClick={() => onOpenEditor(art)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-purple-300 cursor-pointer"
                  >
                    Open Article
                  </button>

                  <button
                    onClick={() => void copyBroadcast(art)}
                    className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-purple-600 text-xs font-semibold text-white cursor-pointer"
                  >
                    {copiedId === art.id ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedId === art.id ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
