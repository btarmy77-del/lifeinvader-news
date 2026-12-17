import {
  BarChart3,
  BookOpen,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Radio,
  Settings,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type { AppSettings, User } from '../../shared/types';

export type NavSection =
  | 'dashboard'
  | 'generate'
  | 'humanizer'
  | 'library'
  | 'radio'
  | 'templates'
  | 'analytics'
  | 'settings'
  | 'editor';

interface SidebarProps {
  active: NavSection;
  onNavigate: (section: NavSection) => void;
  user: User;
  settings: AppSettings | null;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: Exclude<NavSection, 'editor'>;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'generate', label: 'Generate Article', icon: Sparkles },
  { id: 'humanizer', label: 'AI Humanizer', icon: Wand2 },
  { id: 'library', label: 'Article Library', icon: BookOpen },
  { id: 'radio', label: 'Radio Summaries', icon: Radio },
  { id: 'templates', label: 'Templates', icon: FileText },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  active,
  onNavigate,
  user,
  settings,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const aiReady = Boolean(
    settings &&
      ((settings.aiProvider === 'gemini' && settings.hasGeminiKey) ||
        (settings.aiProvider === 'openai' && settings.hasOpenAIKey) ||
        (settings.aiProvider === 'custom' && settings.hasCustomKey))
  );

  const navContent = (
    <div className="flex flex-col h-full bg-[#070a14] border-r border-purple-500/20 w-64 select-none">
      <div className="p-5 border-b border-purple-500/20 flex items-center justify-between">
        <div>
          <div className="font-display text-lg font-black tracking-wider li-gradient-text">
            LIFEINVADER
          </div>
          <div className="text-[11px] uppercase tracking-[0.22em] text-sky-400/80 font-medium">
            News Desk OS
          </div>
        </div>
        <button
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* AI status indicator */}
      <div className="px-4 pt-4">
        <button
          onClick={() => {
            onNavigate('settings');
            onCloseMobile();
          }}
          className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition cursor-pointer ${
            aiReady
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/15'
              : 'bg-amber-500/10 border-amber-500/35 text-amber-200 hover:bg-amber-500/15'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold">
              {aiReady ? 'Vision AI Ready' : 'AI Key Required'}
            </span>
            <span
              className={`w-2 h-2 rounded-full ${
                aiReady ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
              }`}
            />
          </div>
          <div className="text-[11px] opacity-80 mt-0.5 truncate">
            {settings
              ? `${settings.aiProvider.toUpperCase()} · ${settings.aiModel}`
              : 'Loading configuration...'}
          </div>
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto mt-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            active === item.id ||
            (active === 'editor' && item.id === 'library');
          return (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                isActive
                  ? 'bg-gradient-to-r from-fuchsia-600/25 via-purple-600/20 to-sky-500/15 text-white border border-purple-500/40 shadow-[0_0_18px_rgba(168,85,247,0.18)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <Icon
                className={`w-4 h-4 ${
                  isActive ? 'text-fuchsia-400' : 'text-slate-500'
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-purple-500/20 bg-[#05070f]">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-100 truncate">
              {user.name}
            </div>
            <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
          </div>
          <button
            onClick={onLogout}
            title="Sign out"
            className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}

export function MobileTopBar({
  onOpen,
  title,
}: {
  onOpen: () => void;
  title: string;
}) {
  return (
    <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-[#070a14]/95 backdrop-blur border-b border-purple-500/20">
      <div className="flex items-center gap-3">
        <button
          onClick={onOpen}
          className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-200"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="font-display font-bold text-sm tracking-wide li-gradient-text">
          {title}
        </span>
      </div>
    </header>
  );
}
