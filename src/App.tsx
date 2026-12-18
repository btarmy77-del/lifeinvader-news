import { useCallback, useEffect, useState } from 'react';
import type {
  AppSettings,
  Article,
  DashboardStats,
  User,
} from '../shared/types';
import { api } from './lib/api';
import {
  clearArticleBackup,
  readArticleBackup,
  writeArticleBackup,
} from './lib/articleBackup';
import { AuthScreen } from './components/AuthScreen';
import { MobileTopBar, Sidebar, type NavSection } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { GenerateArticleView } from './components/GenerateArticleView';
import { ArticleLibraryView } from './components/ArticleLibraryView';
import { ArticleEditorView } from './components/ArticleEditorView';
import { RadioSummariesView } from './components/RadioSummariesView';
import { TemplatesView } from './components/TemplatesView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';
import { HumanizerWorkspaceView } from './components/HumanizerWorkspaceView';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [articles, setArticles] = useState<Article[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [activeArticle, setActiveArticle] = useState<Article | null>(null);
  const [humanizerArticle, setHumanizerArticle] = useState<Article | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [settingsRes, articlesRes, statsRes] = await Promise.all([
        api.settings.get(),
        api.articles.list({ sort: 'newest' }),
        api.articles.dashboard(),
      ]);
      setSettings(settingsRes.settings);

      let resolvedArticles = articlesRes.articles;
      let resolvedStats = statsRes;

      // Auto-restore previous articles from browser backup if ephemeral SQLite restarted empty
      if (
        resolvedArticles.length === 0 &&
        settingsRes.settings.databaseBackend === 'sqlite'
      ) {
        const backup = await readArticleBackup();
        if (backup.length > 0) {
          const restored = await api.articles.restore(backup);
          resolvedArticles = restored.articles;
          resolvedStats = await api.articles.dashboard();
        }
      }

      setArticles(resolvedArticles);
      setStats(resolvedStats);

      if (resolvedArticles.length > 0) {
        void writeArticleBackup(resolvedArticles);
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    api.auth
      .me()
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, []);

  useEffect(() => {
    if (user) {
      void loadWorkspaceData();
    }
  }, [user, loadWorkspaceData]);

  async function handleLogout() {
    await api.auth.logout();
    setUser(null);
    setActiveArticle(null);
    setSection('dashboard');
  }

  function handleOpenArticle(art: Article) {
    setActiveArticle(art);
    setSection('editor');
  }

  function handleArticleCreated(art: Article) {
    setArticles((prev) => {
      const next = [art, ...prev.filter((p) => p.id !== art.id)];
      void writeArticleBackup(next);
      return next;
    });
    void api.articles.dashboard().then(setStats);
  }

  function handleArticleUpdated(art: Article) {
    setArticles((prev) => {
      const next = prev.map((p) => (p.id === art.id ? art : p));
      void writeArticleBackup(next);
      return next;
    });
    if (activeArticle?.id === art.id) {
      setActiveArticle(art);
    }
    void api.articles.dashboard().then(setStats);
  }

  function handleArticleDeleted(id: string) {
    setArticles((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (next.length === 0) {
        void clearArticleBackup();
      } else {
        void writeArticleBackup(next);
      }
      return next;
    });
    if (activeArticle?.id === id) {
      setActiveArticle(null);
    }
    void api.articles.dashboard().then(setStats);
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#05060b] flex items-center justify-center text-slate-400 text-sm">
        Initializing LifeInvader Newsroom...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onSuccess={(u) => setUser(u)} />;
  }

  const sectionTitleMap: Record<NavSection, string> = {
    dashboard: 'Dashboard',
    generate: 'Generate Article',
    humanizer: 'AI Humanizer',
    library: 'Article Library',
    radio: 'Radio Summaries',
    templates: 'Templates',
    analytics: 'Analytics',
    settings: 'Settings',
    editor: activeArticle ? `Editor · ${activeArticle.articleNumber}` : 'Editor',
  };

  return (
    <div className="min-h-screen bg-[#05060b] text-slate-100 flex">
      <Sidebar
        active={section}
        onNavigate={(next) => setSection(next)}
        user={user}
        settings={settings}
        onLogout={() => void handleLogout()}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <MobileTopBar
          onOpen={() => setMobileNavOpen(true)}
          title={sectionTitleMap[section]}
        />

        <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {section === 'dashboard' && (
            <DashboardView
              stats={stats}
              settings={settings}
              loading={loadingData}
              onRefresh={() => void loadWorkspaceData()}
              onOpenArticle={handleOpenArticle}
              onNavigateGenerate={() => setSection('generate')}
              onNavigateLibrary={() => setSection('library')}
              onNavigateSettings={() => setSection('settings')}
            />
          )}

          {section === 'generate' && (
            <GenerateArticleView
              settings={settings}
              onArticleCreated={handleArticleCreated}
              onOpenArticle={handleOpenArticle}
              onNavigateSettings={() => setSection('settings')}
            />
          )}

          {section === 'humanizer' && settings && (
            <HumanizerWorkspaceView
              articles={articles}
              settings={settings}
              initialArticle={humanizerArticle}
              onArticleUpdated={handleArticleUpdated}
              onOpenEditor={handleOpenArticle}
              onNavigateSettings={() => setSection('settings')}
            />
          )}

          {section === 'library' && settings && (
            <ArticleLibraryView
              articles={articles}
              settings={settings}
              onOpenEditor={handleOpenArticle}
              onRefresh={() => void loadWorkspaceData()}
              onDeleted={handleArticleDeleted}
            />
          )}

          {section === 'editor' && activeArticle && settings && (
            <ArticleEditorView
              article={activeArticle}
              settings={settings}
              onBack={() => setSection('library')}
              onUpdated={handleArticleUpdated}
              onOpenHumanizer={(art) => {
                setHumanizerArticle(art);
                setSection('humanizer');
              }}
            />
          )}

          {section === 'radio' && settings && (
            <RadioSummariesView
              articles={articles}
              settings={settings}
              onUpdated={handleArticleUpdated}
              onOpenEditor={handleOpenArticle}
            />
          )}

          {section === 'templates' && settings && (
            <TemplatesView
              settings={settings}
              onSettingsUpdated={setSettings}
            />
          )}

          {section === 'analytics' && settings && (
            <AnalyticsView
              stats={stats}
              articles={articles}
              settings={settings}
            />
          )}

          {section === 'settings' && settings && (
            <SettingsView
              settings={settings}
              onSettingsUpdated={setSettings}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
