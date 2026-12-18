import { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  Image as ImageIcon,
  Layers,
  Search,
  Trash2,
} from 'lucide-react';
import {
  ARTICLE_CATEGORIES,
  type AppSettings,
  type Article,
} from '../../shared/types';
import { formatFullArticleText } from '../../shared/validation';
import { api } from '../lib/api';
import { ArticlePreviewModal } from './ArticlePreviewPanel';

interface ArticleLibraryViewProps {
  articles: Article[];
  settings: AppSettings;
  onOpenEditor: (article: Article) => void;
  onRefresh: () => void;
  onDeleted?: (id: string) => void;
}

export function ArticleLibraryView({
  articles,
  settings,
  onOpenEditor,
  onRefresh,
  onDeleted,
}: ArticleLibraryViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'alphabetical'>(
    'newest'
  );
  const [previewArticle, setPreviewArticle] = useState<Article | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = articles.filter((a) => {
      if (categoryFilter !== 'All' && a.category !== categoryFilter) {
        return false;
      }
      if (statusFilter !== 'all' && a.status !== statusFilter) {
        return false;
      }
      if (dateFilter && !a.createdAt.startsWith(dateFilter)) {
        return false;
      }
      if (q) {
        const hay = [
          a.headline,
          a.subjectName,
          a.articleNumber,
          a.category,
          a.createdAt,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...result].sort((a, b) => {
      if (sort === 'oldest') {
        return a.createdAt.localeCompare(b.createdAt);
      }
      if (sort === 'alphabetical') {
        return a.headline.localeCompare(b.headline);
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [articles, search, categoryFilter, statusFilter, dateFilter, sort]);

  async function handleCopy(art: Article) {
    await navigator.clipboard.writeText(
      formatFullArticleText(art.headline, art.paragraphs, art.reporterName)
    );
    setCopiedId(art.id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  async function handleDuplicate(art: Article) {
    setBusyId(art.id);
    try {
      await api.articles.duplicate(art.id);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleArchiveToggle(art: Article) {
    setBusyId(art.id);
    try {
      await api.articles.update(art.id, {
        status: art.status === 'archived' ? 'draft' : 'archived',
      });
      onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(art: Article) {
    if (
      !window.confirm(
        `Delete ${art.articleNumber} ("${art.headline}")? Its article number will be permanently retired.`
      )
    ) {
      return;
    }
    setBusyId(art.id);
    try {
      await api.articles.delete(art.id);
      if (onDeleted) {
        onDeleted(art.id);
      } else {
        onRefresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-extrabold text-white">
            Article Library
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {articles.length} total articles stored · Sequential IDs never reused
          </p>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="li-panel rounded-2xl p-4 space-y-3">
        <div className="grid md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search headline, business, LI-0001, category..."
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-purple-500"
            />
          </div>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by creation date"
            className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-purple-500"
          />

          <select
            value={sort}
            onChange={(e) =>
              setSort(e.target.value as 'newest' | 'oldest' | 'alphabetical')
            }
            className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-purple-500"
          >
            <option value="newest">Sort: Newest First</option>
            <option value="oldest">Sort: Oldest First</option>
            <option value="alphabetical">Sort: Alphabetical (A–Z)</option>
          </select>
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap gap-2 pt-1">
          {['all', 'draft', 'published', 'archived'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 rounded-full text-xs font-semibold capitalize transition cursor-pointer ${
                statusFilter === st
                  ? 'bg-fuchsia-600/30 border border-fuchsia-400/50 text-white'
                  : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {st === 'all' ? 'All Statuses' : st}
            </button>
          ))}
          <span className="border-r border-slate-800 mx-1" />
          {['All', ...ARTICLE_CATEGORIES].map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-sky-600/30 border border-sky-400/50 text-sky-100'
                  : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <div className="li-panel rounded-2xl p-12 text-center text-sm text-slate-400">
          No articles match your current search or filter criteria.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((art) => (
            <div
              key={art.id}
              className="li-panel rounded-2xl overflow-hidden flex flex-col justify-between hover:border-purple-400/50 transition"
            >
              <div>
                <div className="relative aspect-video bg-slate-950">
                  {art.thumbnailUrl || art.imageUrl ? (
                    <img
                      src={art.thumbnailUrl || art.imageUrl || ''}
                      alt={art.headline}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-600">
                      <ImageIcon className="w-8 h-8" />
                    </div>
                  )}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-md bg-black/80 border border-purple-500/40 font-mono-code text-xs text-fuchsia-300 font-bold">
                      {art.articleNumber}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                        art.status === 'published'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : art.status === 'archived'
                          ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                          : 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                      }`}
                    >
                      {art.status}
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-sky-300">
                    <span className="font-semibold">{art.category}</span>
                    <span className="text-slate-500">
                      {new Date(art.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-white line-clamp-2">
                    {art.headline}
                  </h3>
                  <div className="text-xs text-slate-400">
                    Reporter: {art.reporterName}
                  </div>
                </div>
              </div>

              <div className="px-4 py-3 border-t border-slate-800/80 bg-[#060913]/80 flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => onOpenEditor(art)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/40 text-xs font-semibold text-white cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  onClick={() => setPreviewArticle(art)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-sky-300 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview
                </button>
                <button
                  onClick={() => void handleCopy(art)}
                  title="Copy full article"
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
                >
                  {copiedId === art.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  onClick={() => setPreviewArticle(art)}
                  title="Download PNG / PDF"
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => void handleDuplicate(art)}
                  disabled={busyId === art.id}
                  title="Duplicate article"
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => void handleArchiveToggle(art)}
                  disabled={busyId === art.id}
                  title={
                    art.status === 'archived' ? 'Restore to draft' : 'Archive'
                  }
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => void handleDelete(art)}
                  disabled={busyId === art.id}
                  title="Delete article"
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-900/60 border border-slate-700 text-rose-300 ml-auto cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {previewArticle && (
        <ArticlePreviewModal
          article={previewArticle}
          settings={settings}
          onClose={() => setPreviewArticle(null)}
        />
      )}
    </div>
  );
}
