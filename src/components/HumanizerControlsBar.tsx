import {
  AlignLeft,
  Cpu,
  Globe2,
  Layers,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  INTENSITY_GUIDANCE,
  MODE_LIST,
  SUPPORTED_LANGUAGES,
} from '../../shared/humanizer/modes';
import type {
  DetectedLanguage,
  HumanizationMode,
  ModelTier,
  RewritingIntensity,
} from '../../shared/humanizer/types';

interface HumanizerControlsBarProps {
  mode: HumanizationMode;
  onModeChange: (mode: HumanizationMode) => void;
  customStyle: string;
  onCustomStyleChange: (val: string) => void;
  intensity: RewritingIntensity;
  onIntensityChange: (val: RewritingIntensity) => void;
  editorialPolish: boolean;
  onEditorialPolishChange: (val: boolean) => void;
  modelTier: ModelTier;
  onModelTierChange: (val: ModelTier) => void;
  variations: 1 | 2 | 3;
  onVariationsChange: (val: 1 | 2 | 3) => void;
  preserveFormatting: boolean;
  onPreserveFormattingChange: (val: boolean) => void;
  paragraphByParagraph: boolean;
  onParagraphByParagraphChange: (val: boolean) => void;
  targetLanguage: string;
  onTargetLanguageChange: (val: string) => void;
  detectedLanguage: DetectedLanguage | null;
}

export function HumanizerControlsBar({
  mode,
  onModeChange,
  customStyle,
  onCustomStyleChange,
  intensity,
  onIntensityChange,
  editorialPolish,
  onEditorialPolishChange,
  modelTier,
  onModelTierChange,
  variations,
  onVariationsChange,
  preserveFormatting,
  onPreserveFormattingChange,
  paragraphByParagraph,
  onParagraphByParagraphChange,
  targetLanguage,
  onTargetLanguageChange,
  detectedLanguage,
}: HumanizerControlsBarProps) {
  const activeModeObj = MODE_LIST.find((m) => m.id === mode);

  return (
    <section className="li-panel rounded-2xl p-4 space-y-4">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-fuchsia-300">
            <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />
            <span>Humanization Mode</span>
          </div>
          {activeModeObj && (
            <span className="text-xs text-slate-400">
              {activeModeObj.description}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {MODE_LIST.map((m) => {
            const active = m.id === mode;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onModeChange(m.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-fuchsia-600 to-purple-600 text-white shadow'
                    : 'border border-slate-800 bg-slate-900/90 text-slate-300 hover:border-purple-500/40 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {mode === 'custom' && (
          <div>
            <label
              htmlFor="custom-style-input"
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Custom Style Instructions
            </label>
            <input
              id="custom-style-input"
              type="text"
              value={customStyle}
              onChange={(e) => onCustomStyleChange(e.target.value)}
              placeholder='e.g., "Write like an investigative Los Santos reporter—crisp, natural, zero buzzwords."'
              maxLength={600}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-fuchsia-500 focus:outline-none"
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 border-t border-slate-800/80 pt-3.5 md:grid-cols-2 lg:grid-cols-5">
        <div className="flex flex-col gap-1.5">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <SlidersHorizontal className="h-3 w-3" />
            Rewriting Intensity
          </span>
          <div className="grid grid-cols-3 rounded-xl border border-slate-800 bg-slate-950 p-0.5">
            {(['light', 'balanced', 'deep'] as RewritingIntensity[]).map(
              (level) => (
                <button
                  key={level}
                  type="button"
                  title={INTENSITY_GUIDANCE[level].description}
                  onClick={() => onIntensityChange(level)}
                  className={`rounded-lg py-1 text-xs font-medium transition cursor-pointer ${
                    intensity === level
                      ? 'bg-slate-800 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {INTENSITY_GUIDANCE[level].label}
                </button>
              )
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <Cpu className="h-3 w-3" />
            Model Quality
          </span>
          <div className="grid grid-cols-3 rounded-xl border border-slate-800 bg-slate-950 p-0.5">
            {(
              [
                { id: 'default', label: 'Default' },
                { id: 'pro', label: 'Pro' },
                { id: 'fast', label: 'Fast' },
              ] as const
            ).map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => onModelTierChange(tier.id)}
                className={`rounded-lg py-1 text-xs font-medium transition cursor-pointer ${
                  modelTier === tier.id
                    ? 'bg-slate-800 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tier.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <Layers className="h-3 w-3" />
            Output Variations
          </span>
          <div className="grid grid-cols-3 rounded-xl border border-slate-800 bg-slate-950 p-0.5">
            {([1, 2, 3] as const).map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => onVariationsChange(count)}
                className={`rounded-lg py-1 text-xs font-medium transition cursor-pointer ${
                  variations === count
                    ? 'bg-slate-800 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {count}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="humanizer-language"
            className="flex items-center justify-between text-[11px] font-medium text-slate-400"
          >
            <span className="flex items-center gap-1.5">
              <Globe2 className="h-3 w-3" />
              Language
            </span>
            {detectedLanguage && targetLanguage === 'Auto-detect' && (
              <span className="text-[10px] text-sky-400">
                {detectedLanguage.name}
              </span>
            )}
          </label>
          <select
            id="humanizer-language"
            value={targetLanguage}
            onChange={(e) => onTargetLanguageChange(e.target.value)}
            className="h-[30px] rounded-xl border border-slate-800 bg-slate-950 px-2.5 text-xs font-medium text-slate-200 focus:border-purple-500 focus:outline-none"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col justify-end gap-1.5">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <AlignLeft className="h-3 w-3" />
            Editorial & Structure
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
            <label
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-300"
              title="Run a second senior copy-editor pass to strip remaining AI clichés, participial tails, and uniform sentence runs"
            >
              <input
                type="checkbox"
                checked={editorialPolish}
                onChange={(e) => onEditorialPolishChange(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 accent-fuchsia-500"
              />
              <span>2-Pass Polish</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={preserveFormatting}
                onChange={(e) => onPreserveFormattingChange(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 accent-fuchsia-500"
              />
              <span>Format</span>
            </label>
            <label
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-300"
              title="Rewrite each paragraph individually with surrounding context"
            >
              <input
                type="checkbox"
                checked={paragraphByParagraph}
                onChange={(e) =>
                  onParagraphByParagraphChange(e.target.checked)
                }
                className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 accent-fuchsia-500"
              />
              <span>Para-by-para</span>
            </label>
          </div>
        </div>
      </div>
    </section>
  );
}
