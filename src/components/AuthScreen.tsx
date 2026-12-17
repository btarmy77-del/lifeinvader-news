import { useState, type FormEvent } from 'react';
import { Lock, Mail, Newspaper, Radio, ShieldCheck, User as UserIcon } from 'lucide-react';
import { api } from '../lib/api';
import type { User } from '../../shared/types';

interface AuthScreenProps {
  onSuccess: (user: User) => void;
}

export function AuthScreen({ onSuccess }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('editor@lifeinvader.ls');
  const [password, setPassword] = useState('LifeInvader2026!');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.auth.login(email, password)
          : await api.auth.register(email, name, password);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#05060b] text-slate-100 flex items-center justify-center p-4 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-40 -left-40 w-96 h-96 rounded-full bg-fuchsia-600/20 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-40 -right-40 w-96 h-96 rounded-full bg-sky-500/20 blur-[120px]" />

      <div className="w-full max-w-4xl grid md:grid-cols-2 rounded-2xl overflow-hidden li-neon-card">
        {/* Left branding column */}
        <div className="p-8 md:p-10 bg-gradient-to-br from-[#0b1024] via-[#090d1b] to-[#05060b] border-b md:border-b-0 md:border-r border-purple-500/25 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-fuchsia-500/15 border border-fuchsia-400/30 text-fuchsia-300 text-xs font-medium mb-6">
              <Radio className="w-3.5 h-3.5" />
              Los Santos Digital Newsroom
            </div>
            <h1 className="font-display text-3xl font-extrabold tracking-wide li-gradient-text">
              LIFEINVADER NEWS
            </h1>
            <p className="text-slate-300 mt-3 text-sm leading-relaxed">
              Production editorial suite for GTA 5 & FiveM screenshot journalism.
              Analyze storefronts, landmarks, and events independently into
              compliant four-paragraph press reports and radio broadcasts.
            </p>
          </div>

          <div className="mt-8 space-y-3 text-xs text-slate-400">
            <div className="flex items-start gap-2.5">
              <Newspaper className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <span>
                Strict enforcement: 1 image = 1 independent article, 4 paragraphs,
                700–2,000 characters, credited to Mortal IceBerg.
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
              <span>
                Starter newsroom credentials pre-filled for local onboarding:{' '}
                <code className="text-slate-200 font-mono-code">
                  editor@lifeinvader.ls
                </code>{' '}
                /{' '}
                <code className="text-slate-200 font-mono-code">
                  LifeInvader2026!
                </code>
              </span>
            </div>
          </div>
        </div>

        {/* Right auth form */}
        <div className="p-8 md:p-10 bg-[#070913]/95">
          <div className="flex gap-2 p-1 rounded-xl bg-slate-900/90 border border-slate-800 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
                mode === 'login'
                  ? 'bg-gradient-to-r from-fuchsia-600/80 to-indigo-600/80 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
                mode === 'register'
                  ? 'bg-gradient-to-r from-fuchsia-600/80 to-indigo-600/80 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Reporter / Editor Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Mortal IceBerg"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900/80 border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-fuchsia-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Newsroom Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="reporter@lifeinvader.ls"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900/80 border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-fuchsia-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900/80 border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-fuchsia-500"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-sky-600 hover:brightness-110 text-white font-semibold text-sm transition disabled:opacity-60 cursor-pointer"
            >
              {loading
                ? 'Authenticating...'
                : mode === 'login'
                ? 'Enter Newsroom'
                : 'Register Reporter Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
