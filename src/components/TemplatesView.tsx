import { useState } from 'react';
import { Check, FileText, Radio, Save } from 'lucide-react';
import type { AppSettings } from '../../shared/types';
import { buildRadioBroadcast } from '../../shared/validation';
import { api } from '../lib/api';

interface TemplatesViewProps {
  settings: AppSettings;
  onSettingsUpdated: (settings: AppSettings) => void;
}

export function TemplatesView({
  settings,
  onSettingsUpdated,
}: TemplatesViewProps) {
  const [intro, setIntro] = useState(settings.radioIntroTemplate);
  const [credit, setCredit] = useState(settings.radioCreditTemplate);
  const [closing, setClosing] = useState(settings.radioClosingTemplate);
  const [styleInstructions, setStyleInstructions] = useState(
    settings.aiStyleInstructions
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function handleSave() {
    setSaving(true);
    setSaved(false);
    try {
      const res = await api.settings.update({
        radioIntroTemplate: intro,
        radioCreditTemplate: credit,
        radioClosingTemplate: closing,
        aiStyleInstructions: styleInstructions,
      });
      onSettingsUpdated(res.settings);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  }

  const sampleBroadcast = buildRadioBroadcast({
    headline: 'Vinylism Record Store Opens New Listening Lounge in Hawick',
    summaryBody:
      'Music enthusiasts in Hawick now have access to newly organized vinyl displays and listening stations at Vinylism Record Store, highlighting steady neighborhood interest in physical music media.',
    reporterName: settings.defaultReporter,
    introTemplate: intro,
    creditTemplate: credit,
    closingTemplate: closing,
    markdown: false,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-extrabold text-white">
            Editorial & Broadcast Templates
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Official LifeInvader newspaper layout rules and radio script
            templates applied automatically across all generations.
          </p>
        </div>
        <button
          onClick={() => void handleSave()}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-sky-600 text-white text-sm font-semibold hover:brightness-110 cursor-pointer disabled:opacity-60"
        >
          {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          {saving ? 'Saving...' : saved ? 'Templates Saved' : 'Save Templates'}
        </button>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Radio Broadcast Template */}
        <div className="li-panel rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Radio className="w-5 h-5 text-sky-400" />
            Official Radio Station Template
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Official Greeting
            </label>
            <textarea
              rows={2}
              value={intro}
              onChange={(e) => setIntro(e.target.value)}
              className="w-full p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Reporter Credit Line (supports {'{{reporter}}'})
            </label>
            <input
              type="text"
              value={credit}
              onChange={(e) => setCredit(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Official Closing
            </label>
            <textarea
              rows={2}
              value={closing}
              onChange={(e) => setClosing(e.target.value)}
              className="w-full p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100"
            />
          </div>

          <div className="p-4 rounded-xl bg-[#060914] border border-sky-500/30">
            <div className="text-[10px] uppercase tracking-wider text-sky-400 font-bold mb-2">
              Live Template Preview
            </div>
            <div className="text-xs leading-relaxed text-slate-200 whitespace-pre-line">
              {sampleBroadcast}
            </div>
          </div>
        </div>

        {/* Newspaper Format & AI Editorial Directives */}
        <div className="li-panel rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-fuchsia-400" />
            Newspaper Article Blueprint
          </h2>

          <div className="p-4 rounded-xl bg-[#060914] border border-purple-500/30 space-y-2 text-xs text-slate-300">
            <div className="flex justify-between">
              <span>Paragraph Count</span>
              <span className="font-mono-code text-fuchsia-300 font-bold">
                Exactly {settings.requiredParagraphs} paragraphs
              </span>
            </div>
            <div className="flex justify-between">
              <span>Character Range (excl. credit)</span>
              <span className="font-mono-code text-sky-300 font-bold">
                {settings.minCharacters} – {settings.maxCharacters} chars
              </span>
            </div>
            <div className="flex justify-between">
              <span>Mandatory Reporter Credit</span>
              <span className="font-mono-code text-emerald-300 font-bold">
                Reported By: {settings.defaultReporter}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Radio Summary Body Limit</span>
              <span className="font-mono-code text-amber-300 font-bold">
                {settings.radioMinWords} – {settings.radioMaxWords} words
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              AI Journalistic Style Instructions
            </label>
            <textarea
              rows={7}
              value={styleInstructions}
              onChange={(e) => setStyleInstructions(e.target.value)}
              className="w-full p-3.5 rounded-xl bg-slate-900 border border-slate-800 text-xs leading-relaxed text-slate-100"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
