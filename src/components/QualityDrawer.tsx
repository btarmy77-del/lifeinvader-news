import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import type { QualityReport, TextAnalysis } from '../../shared/humanizer/types';

interface QualityDrawerProps {
  quality: QualityReport;
  outputAnalysis: TextAnalysis;
}

export function QualityDrawer({ quality, outputAnalysis }: QualityDrawerProps) {
  const [expanded, setExpanded] = useState(false);

  const deltaLabel =
    quality.burstinessDelta > 0
      ? `+${quality.burstinessDelta}`
      : `${quality.burstinessDelta}`;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/80">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left cursor-pointer"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100">
            <ShieldCheck
              className={`h-4 w-4 ${
                quality.overallScore >= 80
                  ? 'text-emerald-400'
                  : 'text-amber-400'
              }`}
            />
            QA Verification: {quality.overallScore}%
          </span>

          <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-medium text-slate-300 border border-slate-800">
            Sentence variety: {quality.inputBurstiness} →{' '}
            {quality.outputBurstiness} ({deltaLabel})
          </span>

          <span
            className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-medium text-slate-300 border border-slate-800"
            title="Stylistic AI-pattern density (clichés, participial tails, uniform rhythm). Lower is more natural."
          >
            AI-pattern risk: {quality.inputAiCadence} → {quality.outputAiCadence}
          </span>

          <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-medium text-slate-300 border border-slate-800">
            Readability: {outputAnalysis.readabilityScore}/100
          </span>

          {quality.warnings.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
              <AlertCircle className="h-3 w-3" />
              {quality.warnings.length} note
              {quality.warnings.length > 1 ? 's' : ''}
            </span>
          )}
        </div>

        <span className="text-slate-400">
          {expanded ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-slate-800 px-3.5 py-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {quality.checks.map((check) => (
              <div
                key={check.id}
                className="flex items-start gap-2 rounded-lg bg-slate-900/90 p-2.5 text-xs border border-slate-800"
              >
                {check.passed ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                ) : (
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                )}
                <div>
                  <div className="font-medium text-slate-100">
                    {check.label}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {check.detail}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <p className="mt-2.5 flex items-start gap-1.5 text-[11px] text-slate-400">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span>
              QA checks verify factual anchors, citations, completeness, and
              sentence-length rhythm while keeping numbers and entities intact.
            </span>
          </p>
        </div>
      )}
    </div>
  );
}
