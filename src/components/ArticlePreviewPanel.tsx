import { useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  Check,
  Copy,
  Download,
  FileDown,
  Monitor,
  Newspaper,
  Printer,
  Radio,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import type { AppSettings, Article } from '../../shared/types';
import {
  buildRadioBroadcast,
  formatFullArticleText,
  formatReporterCredit,
} from '../../shared/validation';

interface ArticlePreviewPanelProps {
  article: Article;
  settings: AppSettings;
  embedded?: boolean;
  onClose?: () => void;
}

export function ArticlePreviewModal({
  article,
  settings,
  embedded = false,
  onClose,
}: ArticlePreviewPanelProps) {
  const [mode, setMode] = useState<'newspaper' | 'radio'>('newspaper');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>(
    'desktop'
  );
  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'article' | 'radio' | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const widthClass =
    viewport === 'desktop'
      ? 'max-w-4xl'
      : viewport === 'tablet'
      ? 'max-w-2xl'
      : 'max-w-sm';

  const displayDate = new Date(
    article.publishedAt || article.createdAt
  ).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const fullArticleText = formatFullArticleText(
    article.headline,
    article.paragraphs,
    article.reporterName
  );
  const fullRadioText = buildRadioBroadcast({
    headline: article.radioHeadline || article.headline,
    summaryBody: article.radioSummaryBody,
    reporterName: article.reporterName,
    radioLink: article.radioLink,
    introTemplate: settings.radioIntroTemplate,
    creditTemplate: settings.radioCreditTemplate,
    closingTemplate: settings.radioClosingTemplate,
    markdown: false,
  });

  async function handleCopy(type: 'article' | 'radio') {
    await navigator.clipboard.writeText(
      type === 'article' ? fullArticleText : fullRadioText
    );
    setCopied(type);
    setTimeout(() => setCopied(null), 1800);
  }

  async function handleDownloadPng() {
    if (!cardRef.current) return;
    setExporting('png');
    setExportError(null);
    try {
      const dataUrl = await toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: '#05060b',
      });
      const link = document.createElement('a');
      link.download = `${article.articleNumber}-${mode}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to export PNG.'
      );
    } finally {
      setExporting(null);
    }
  }

  async function handleDownloadPdf() {
    if (!cardRef.current) return;
    setExporting('pdf');
    setExportError(null);
    try {
      const dataUrl = await toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: '#05060b',
      });
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image load failed for PDF.'));
        img.src = dataUrl;
      });

      const pdf = new jsPDF({
        orientation: img.width > img.height ? 'landscape' : 'portrait',
        unit: 'px',
        format: [img.width, img.height],
      });
      pdf.addImage(dataUrl, 'PNG', 0, 0, img.width, img.height);
      pdf.save(`${article.articleNumber}-${mode}.pdf`);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to export PDF.'
      );
    } finally {
      setExporting(null);
    }
  }

  const body = (
    <div className="space-y-4">
      {/* Control Bar */}
      <div className="li-panel rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex p-1 rounded-xl bg-slate-950 border border-slate-800">
            <button
              onClick={() => setMode('newspaper')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                mode === 'newspaper'
                  ? 'bg-gradient-to-r from-fuchsia-600 to-purple-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Newspaper className="w-3.5 h-3.5" />
              Newspaper
            </button>
            <button
              onClick={() => setMode('radio')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                mode === 'radio'
                  ? 'bg-gradient-to-r from-sky-600 to-indigo-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              Radio Broadcast
            </button>
          </div>

          <div className="hidden sm:flex p-1 rounded-xl bg-slate-950 border border-slate-800">
            <button
              onClick={() => setViewport('desktop')}
              title="Desktop preview"
              className={`p-1.5 rounded-lg cursor-pointer ${
                viewport === 'desktop'
                  ? 'bg-slate-800 text-sky-300'
                  : 'text-slate-500 hover:text-slate-200'
              }`}
            >
              <Monitor className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewport('tablet')}
              title="Tablet preview"
              className={`p-1.5 rounded-lg cursor-pointer ${
                viewport === 'tablet'
                  ? 'bg-slate-800 text-sky-300'
                  : 'text-slate-500 hover:text-slate-200'
              }`}
            >
              <Tablet className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewport('mobile')}
              title="Mobile preview"
              className={`p-1.5 rounded-lg cursor-pointer ${
                viewport === 'mobile'
                  ? 'bg-slate-800 text-sky-300'
                  : 'text-slate-500 hover:text-slate-200'
              }`}
            >
              <Smartphone className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void handleCopy('article')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
          >
            {copied === 'article' ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-fuchsia-400" />
            )}
            Copy Article
          </button>
          <button
            onClick={() => void handleCopy('radio')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
          >
            {copied === 'radio' ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-sky-400" />
            )}
            Copy Radio
          </button>
          <button
            onClick={() => void handleDownloadPng()}
            disabled={exporting !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/50 text-xs font-semibold text-purple-100 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting === 'png' ? 'Rendering...' : 'PNG'}
          </button>
          <button
            onClick={() => void handleDownloadPdf()}
            disabled={exporting !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600/25 hover:bg-sky-600/40 border border-sky-400/50 text-xs font-semibold text-sky-100 cursor-pointer disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5" />
            {exporting === 'pdf' ? 'Rendering...' : 'PDF'}
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {exportError && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
          {exportError}
        </div>
      )}

      {/* Visual Card */}
      <div className="flex justify-center">
        <div
          id="lifeinvader-print-area"
          ref={cardRef}
          className={`w-full ${widthClass} transition-all duration-300 rounded-2xl overflow-hidden bg-[#060813] border-2 border-purple-500/80 shadow-[0_0_40px_rgba(168,85,247,0.22),inset_0_0_30px_rgba(56,189,248,0.12)]`}
        >
          {/* Neon Top Accent Strip */}
          <div className="h-1.5 bg-gradient-to-r from-pink-500 via-purple-500 to-sky-400" />

          {/* Newspaper Masthead */}
          <div className="px-6 md:px-8 pt-6 pb-4 border-b border-sky-500/30 bg-gradient-to-b from-[#0b1126] to-[#060813]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-code text-sky-300/90 mb-2">
              <span className="px-2.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/35 font-semibold">
                {article.articleNumber}
              </span>
              <span className="uppercase tracking-widest text-fuchsia-300">
                {article.category}
              </span>
              <span>{displayDate}</span>
            </div>

            <div className="text-center py-2">
              <div className="font-display text-2xl sm:text-3xl md:text-4xl font-black tracking-[0.12em] bg-gradient-to-r from-pink-400 via-fuchsia-400 to-sky-400 bg-clip-text text-transparent">
                LIFEINVADER NEWS
              </div>
              <div className="text-[10px] uppercase tracking-[0.35em] text-slate-400 mt-1">
                Los Santos Independent Press & Broadcast Network
              </div>
            </div>
          </div>

          {mode === 'newspaper' ? (
            <div className="p-6 md:p-8 space-y-6">
              {/* Featured Image */}
              {article.imageUrl && (
                <div className="rounded-xl overflow-hidden border border-sky-400/40 shadow-[0_0_25px_rgba(56,189,248,0.14)] bg-black">
                  <img
                    src={article.imageUrl}
                    alt={article.headline}
                    crossOrigin="anonymous"
                    className="w-full max-h-[420px] object-cover"
                  />
                </div>
              )}

              {/* Prominent Headline */}
              <div className="border-l-4 border-pink-500 pl-4 py-1">
                <h2 className="font-serif-news text-2xl md:text-3xl font-bold text-white leading-tight">
                  {article.headline}
                </h2>
                {article.subjectName && (
                  <div className="text-xs uppercase tracking-widest text-sky-300/80 mt-1.5 font-medium">
                    Subject: {article.subjectName}
                  </div>
                )}
              </div>

              {/* Four-Paragraph Newspaper Layout */}
              <div className="space-y-4 font-serif-news text-[15.5px] md:text-[16.5px] leading-7 text-slate-200">
                {article.paragraphs.map((para, idx) => (
                  <p key={idx} className="text-pretty">
                    {para}
                  </p>
                ))}
              </div>

              {/* Reporter Credit Footer */}
              <div className="pt-5 border-t border-purple-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold tracking-wide text-pink-300">
                  {formatReporterCredit(article.reporterName)}
                </span>
                <span className="font-mono-code text-slate-400">
                  {article.articleNumber} · {displayDate}
                </span>
              </div>
            </div>
          ) : (
            <div className="p-6 md:p-8 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/15 border border-sky-400/40 text-sky-300 text-xs font-semibold">
                <Radio className="w-4 h-4" />
                On-Air Radio Broadcast Script
              </div>

              <div className="p-6 rounded-2xl bg-[#0a0f22] border border-sky-400/35 space-y-4 text-slate-100 leading-relaxed text-base">
                <p className="font-bold text-pink-300">
                  {settings.radioIntroTemplate}
                </p>
                <p className="font-display text-lg font-bold text-sky-300">
                  {article.radioHeadline || article.headline}
                </p>
                <p className="text-slate-200">{article.radioSummaryBody}</p>
                <p className="text-purple-200 font-medium">
                  {settings.radioCreditTemplate.replace(
                    /\{\{reporter\}\}/g,
                    article.reporterName || settings.defaultReporter
                  )}
                </p>
                {article.radioLink && article.radioLink.trim() && (
                  <p className="text-sm break-all">
                    <a
                      href={article.radioLink.trim()}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sky-300 hover:text-sky-200 underline underline-offset-2"
                    >
                      🔗 {article.radioLink.trim()}
                    </a>
                  </p>
                )}
                <p className="font-bold text-sky-300">
                  {settings.radioClosingTemplate}
                </p>
              </div>
            </div>
          )}

          <div className="h-1 bg-gradient-to-r from-sky-400 via-purple-500 to-pink-500" />
        </div>
      </div>
    </div>
  );

  if (embedded) return body;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm overflow-y-auto p-4 md:p-8">
      <div className="max-w-5xl mx-auto">{body}</div>
    </div>
  );
}
