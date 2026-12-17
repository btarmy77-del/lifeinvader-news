import { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Database,
  KeyRound,
  Loader2,
  Save,
  Shield,
  Sliders,
} from 'lucide-react';
import type { AIProvider, AppSettings } from '../../shared/types';
import { api } from '../lib/api';

interface SettingsViewProps {
  settings: AppSettings;
  onSettingsUpdated: (settings: AppSettings) => void;
}

export function SettingsView({
  settings,
  onSettingsUpdated,
}: SettingsViewProps) {
  const [defaultReporter, setDefaultReporter] = useState(
    settings.defaultReporter
  );
  const [minCharacters, setMinCharacters] = useState(settings.minCharacters);
  const [maxCharacters, setMaxCharacters] = useState(settings.maxCharacters);
  const [requiredParagraphs, setRequiredParagraphs] = useState(
    settings.requiredParagraphs
  );
  const [radioMinWords, setRadioMinWords] = useState(settings.radioMinWords);
  const [radioMaxWords, setRadioMaxWords] = useState(settings.radioMaxWords);
  const [radioIntroTemplate, setRadioIntroTemplate] = useState(
    settings.radioIntroTemplate
  );
  const [radioCreditTemplate, setRadioCreditTemplate] = useState(
    settings.radioCreditTemplate
  );
  const [radioClosingTemplate, setRadioClosingTemplate] = useState(
    settings.radioClosingTemplate
  );

  const [aiProvider, setAiProvider] = useState<AIProvider>(settings.aiProvider);
  const [aiModel, setAiModel] = useState(settings.aiModel);
  const [aiBaseUrl, setAiBaseUrl] = useState(settings.aiBaseUrl);
  const [aiTemperature, setAiTemperature] = useState(settings.aiTemperature);
  const [aiImageDetail, setAiImageDetail] = useState<'high' | 'low' | 'auto'>(
    settings.aiImageDetail
  );
  const [aiStyleInstructions, setAiStyleInstructions] = useState(
    settings.aiStyleInstructions
  );

  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [openaiApiKey, setOpenaiApiKey] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  async function handleSave() {
    setSaving(true);
    setSaveMessage(null);
    try {
      const payload: Parameters<typeof api.settings.update>[0] = {
        defaultReporter,
        minCharacters,
        maxCharacters,
        requiredParagraphs,
        radioMinWords,
        radioMaxWords,
        radioIntroTemplate,
        radioCreditTemplate,
        radioClosingTemplate,
        aiProvider,
        aiModel,
        aiBaseUrl,
        aiTemperature,
        aiImageDetail,
        aiStyleInstructions,
      };
      if (geminiApiKey.trim()) payload.geminiApiKey = geminiApiKey.trim();
      if (openaiApiKey.trim()) payload.openaiApiKey = openaiApiKey.trim();
      if (customApiKey.trim()) payload.customApiKey = customApiKey.trim();

      const res = await api.settings.update(payload);
      onSettingsUpdated(res.settings);
      setGeminiApiKey('');
      setOpenaiApiKey('');
      setCustomApiKey('');
      setSaveMessage('Configuration saved securely on the backend.');
    } catch (err) {
      setSaveMessage(
        err instanceof Error ? err.message : 'Failed to save settings.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleClearKey(
    field: 'geminiApiKey' | 'openaiApiKey' | 'customApiKey'
  ) {
    setSaving(true);
    setSaveMessage(null);
    try {
      const res = await api.settings.update({ [field]: '' });
      onSettingsUpdated(res.settings);
      if (field === 'geminiApiKey') setGeminiApiKey('');
      if (field === 'openaiApiKey') setOpenaiApiKey('');
      if (field === 'customApiKey') setCustomApiKey('');
      setSaveMessage('API key removed from saved server settings.');
    } catch (err) {
      setSaveMessage(
        err instanceof Error ? err.message : 'Failed to remove API key.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleTestAI() {
    setTesting(true);
    setTestResult(null);
    try {
      await handleSave();
      const res = await api.settings.testAI();
      setTestResult({ ok: res.ok, message: res.message });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'AI connection test failed.',
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-extrabold text-white">
            Newsroom & AI Configuration
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            API keys are encrypted at rest on the server and never exposed to
            frontend code.
          </p>
        </div>
        <button
          onClick={() => void handleSave()}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-sky-600 text-white text-sm font-semibold hover:brightness-110 cursor-pointer disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          Save All Settings
        </button>
      </div>

      {saveMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {saveMessage}
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* AI Provider Configuration */}
        <div className="li-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Cpu className="w-5 h-5 text-fuchsia-400" />
              AI Vision & Writing Engine
            </h2>
            <button
              onClick={() => void handleTestAI()}
              disabled={testing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-semibold text-sky-200 cursor-pointer disabled:opacity-50"
            >
              {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Test AI Connection
            </button>
          </div>

          {testResult && (
            <div
              className={`p-3 rounded-xl text-xs border ${
                testResult.ok
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              }`}
            >
              {testResult.message}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Active AI Provider
              </label>
              <select
                value={aiProvider}
                onChange={(e) => {
                  const p = e.target.value as AIProvider;
                  setAiProvider(p);
                  if (p === 'gemini') setAiModel('gemini-3.5-flash-lite');
                  if (p === 'openai') setAiModel('gpt-4o');
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
              >
                <option value="gemini">Google Gemini (Vision)</option>
                <option value="openai">OpenAI (GPT-4o / GPT-4.1)</option>
                <option value="custom">Custom OpenAI-Compatible</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Model ID
              </label>
              <input
                type="text"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                placeholder="gemini-3.5-flash-lite or gpt-4o"
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono-code"
              />
            </div>
          </div>

          {aiProvider === 'custom' && (
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Custom Base URL
              </label>
              <input
                type="url"
                value={aiBaseUrl}
                onChange={(e) => setAiBaseUrl(e.target.value)}
                placeholder="https://openrouter.ai/api/v1"
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono-code"
              />
            </div>
          )}

          {/* Secure API Key Inputs */}
          <div className="p-4 rounded-xl bg-[#060914] border border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <KeyRound className="w-4 h-4 text-sky-400" />
              Server-Side API Credentials (Encrypted)
            </div>

            <div>
              <div className="flex justify-between items-center text-[11px] mb-1">
                <span className="text-slate-400">Gemini API Key</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono-code text-emerald-300">
                    {settings.hasGeminiKey
                      ? `Configured (${settings.maskedGeminiKey}) · ${
                          settings.geminiKeySource === 'env'
                            ? 'Env (Persistent)'
                            : settings.databaseBackend === 'postgres'
                            ? 'Postgres (Persistent)'
                            : 'Local SQLite'
                        }`
                      : 'Not set'}
                  </span>
                  {settings.hasGeminiKey && (
                    <button
                      type="button"
                      onClick={() => void handleClearKey('geminiApiKey')}
                      disabled={saving}
                      className="text-rose-400 hover:text-rose-300 underline cursor-pointer disabled:opacity-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
              <input
                type="password"
                value={geminiApiKey}
                onChange={(e) => setGeminiApiKey(e.target.value)}
                placeholder="Enter new Gemini API key to update..."
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
              />
            </div>

            <div>
              <div className="flex justify-between items-center text-[11px] mb-1">
                <span className="text-slate-400">OpenAI API Key</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono-code text-emerald-300">
                    {settings.hasOpenAIKey
                      ? `Configured (${settings.maskedOpenAIKey})`
                      : 'Not set'}
                  </span>
                  {settings.hasOpenAIKey && (
                    <button
                      type="button"
                      onClick={() => void handleClearKey('openaiApiKey')}
                      disabled={saving}
                      className="text-rose-400 hover:text-rose-300 underline cursor-pointer disabled:opacity-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
              <input
                type="password"
                value={openaiApiKey}
                onChange={(e) => setOpenaiApiKey(e.target.value)}
                placeholder="Enter new OpenAI API key to update..."
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
              />
            </div>

            {aiProvider === 'custom' && (
              <div>
                <div className="flex justify-between items-center text-[11px] mb-1">
                  <span className="text-slate-400">Custom Provider API Key</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-code text-emerald-300">
                      {settings.hasCustomKey
                        ? `Configured (${settings.maskedCustomKey})`
                        : 'Not set'}
                    </span>
                    {settings.hasCustomKey && (
                      <button
                        type="button"
                        onClick={() => void handleClearKey('customApiKey')}
                        disabled={saving}
                        className="text-rose-400 hover:text-rose-300 underline cursor-pointer disabled:opacity-50"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="password"
                  value={customApiKey}
                  onChange={(e) => setCustomApiKey(e.target.value)}
                  placeholder="Enter custom provider API key..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                />
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Generation Temperature ({aiTemperature})
              </label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={aiTemperature}
                onChange={(e) => setAiTemperature(Number(e.target.value))}
                className="w-full accent-fuchsia-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Vision Image Detail
              </label>
              <select
                value={aiImageDetail}
                onChange={(e) =>
                  setAiImageDetail(e.target.value as 'high' | 'low' | 'auto')
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
              >
                <option value="high">High (Best for small signs)</option>
                <option value="auto">Auto</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Writing Style Instructions
            </label>
            <textarea
              rows={3}
              value={aiStyleInstructions}
              onChange={(e) => setAiStyleInstructions(e.target.value)}
              className="w-full p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100"
            />
          </div>
        </div>

        {/* Reporter, Article Rules, and Infrastructure */}
        <div className="space-y-6">
          <div className="li-panel rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Sliders className="w-5 h-5 text-sky-400" />
              Reporter & Editorial Rules
            </h2>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Default Reporter Name
              </label>
              <input
                type="text"
                value={defaultReporter}
                onChange={(e) => setDefaultReporter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-fuchsia-200 font-semibold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Min Characters
                </label>
                <input
                  type="number"
                  value={minCharacters}
                  onChange={(e) => setMinCharacters(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono-code"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Max Characters
                </label>
                <input
                  type="number"
                  value={maxCharacters}
                  onChange={(e) => setMaxCharacters(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono-code"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Paragraph Count
                </label>
                <input
                  type="number"
                  value={requiredParagraphs}
                  onChange={(e) => setRequiredParagraphs(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono-code"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Radio Body Min Words
                </label>
                <input
                  type="number"
                  value={radioMinWords}
                  onChange={(e) => setRadioMinWords(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono-code"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Radio Body Max Words
                </label>
                <input
                  type="number"
                  value={radioMaxWords}
                  onChange={(e) => setRadioMaxWords(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono-code"
                />
              </div>
            </div>
          </div>

          <div className="li-panel rounded-2xl p-6 space-y-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Database className="w-5 h-5 text-emerald-400" />
              Database & Media Storage Status
            </h2>
            {settings.databaseBackend === 'sqlite' && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200">
                <strong>Important for Render Free Tier:</strong> Local SQLite
                resets whenever the container restarts or sleeps. To keep API
                keys permanently across restarts, add{' '}
                <code className="font-mono-code">GEMINI_API_KEY</code> in{' '}
                <strong>Render Dashboard → Environment</strong> (or connect a
                PostgreSQL <code className="font-mono-code">DATABASE_URL</code>).
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#060914] border border-slate-800">
                <div className="text-slate-400">Active Database</div>
                <div className="font-mono-code font-bold text-emerald-300 mt-1 uppercase">
                  {settings.databaseBackend}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#060914] border border-slate-800">
                <div className="text-slate-400">Media Storage</div>
                <div className="font-mono-code font-bold text-sky-300 mt-1 uppercase">
                  {settings.storageBackend}
                </div>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#060914] border border-slate-800 text-[11px] text-slate-400 space-y-1">
              <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
                <Shield className="w-3.5 h-3.5 text-purple-400" />
                Optional External Postgres / Supabase Setup
              </div>
              <p>
                Local SQLite + optimized WebP disk storage run zero-config by
                default. To switch to PostgreSQL / Supabase, set{' '}
                <code className="text-slate-200 font-mono-code">
                  DATABASE_URL
                </code>
                ,{' '}
                <code className="text-slate-200 font-mono-code">
                  SUPABASE_URL
                </code>
                , and{' '}
                <code className="text-slate-200 font-mono-code">
                  SUPABASE_SERVICE_ROLE_KEY
                </code>{' '}
                in <code className="text-slate-200 font-mono-code">.env</code>{' '}
                (see <code className="text-slate-200 font-mono-code">.env.example</code>).
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
