import { diffWords } from 'diff';
import { useMemo } from 'react';

interface DiffComparisonProps {
  original: string;
  rewritten: string;
}

export function DiffComparison({ original, rewritten }: DiffComparisonProps) {
  const parts = useMemo(
    () => diffWords(original, rewritten),
    [original, rewritten]
  );

  return (
    <div className="grid h-full grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
        <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <span>Original (Removed / Changed)</span>
          <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
            Source
          </span>
        </div>
        <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-300">
          {parts.map((part, idx) => {
            if (part.added) return null;
            if (part.removed) {
              return (
                <span
                  key={idx}
                  className="rounded bg-rose-500/20 px-0.5 text-rose-200 line-through decoration-rose-400/70"
                >
                  {part.value}
                </span>
              );
            }
            return <span key={idx}>{part.value}</span>;
          })}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
        <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <span>Humanized (Added / Refined)</span>
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
            Output
          </span>
        </div>
        <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
          {parts.map((part, idx) => {
            if (part.removed) return null;
            if (part.added) {
              return (
                <span
                  key={idx}
                  className="rounded bg-emerald-500/20 px-0.5 text-emerald-200"
                >
                  {part.value}
                </span>
              );
            }
            return <span key={idx}>{part.value}</span>;
          })}
        </div>
      </div>
    </div>
  );
}
