import { useState } from 'react';
import {
  LayoutDashboard, Database, Users, BarChart3, BrainCircuit, Target, Menu, X, Trophy, Loader2,
} from 'lucide-react';
import { useData } from '@/lib/DataContext';
import OverviewPage from '@/pages/OverviewPage';
import MatchExplorerPage from '@/pages/MatchExplorerPage';
import TeamAnalyticsPage from '@/pages/TeamAnalyticsPage';
import StatisticalAnalysisPage from '@/pages/StatisticalAnalysisPage';
import MlLabPage from '@/pages/MlLabPage';
import PredictionPage from '@/pages/PredictionPage';
import OnboardingScreen from '@/components/OnboardingScreen';

const NAV = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'explorer', label: 'Match Explorer', icon: Database },
  { key: 'teams', label: 'Team Analytics', icon: Users },
  { key: 'statistics', label: 'Statistical Analysis', icon: BarChart3 },
  { key: 'ml', label: 'ML Lab', icon: BrainCircuit },
  { key: 'predict', label: 'Match Prediction', icon: Target },
] as const;

type PageKey = (typeof NAV)[number]['key'];

export default function App() {
  const { dataset, matches, loading, error } = useData();
  const [page, setPage] = useState<PageKey>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const showOnboarding = !loading && !dataset;

  const content = showOnboarding ? (
    <OnboardingScreen />
  ) : (
    <>
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-navy-700/60 bg-navy-950/90 px-4 sm:px-6 backdrop-blur">
        <button onClick={() => setSidebarOpen((v) => !v)} className="lg:hidden p-2 -ml-2 text-slate-400 hover:text-white">
          <Menu size={20} />
        </button>
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-pitch-500 text-navy-950">
            <Trophy size={17} strokeWidth={2.4} />
          </div>
          <span className="text-sm font-bold text-white">FootPredict AI</span>
        </div>
        <span className="ml-2 hidden sm:inline text-sm text-slate-500">·</span>
        <span className="hidden sm:inline text-sm text-slate-400">
          {NAV.find((n) => n.key === page)!.label}
        </span>
        <span className="ml-auto hidden md:inline text-xs text-slate-500 font-mono tabular-nums">
          {matches.length.toLocaleString()} matches · 1872–2026
        </span>
      </header>

      <main className="p-4 sm:p-6 lg:p-8 max-w-[1500px] mx-auto w-full">
        {error && (
          <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}
        <div key={page} className="animate-fade-up">
          {page === 'overview' && <OverviewPage matches={matches} />}
          {page === 'explorer' && <MatchExplorerPage matches={matches} />}
          {page === 'teams' && <TeamAnalyticsPage matches={matches} />}
          {page === 'statistics' && <StatisticalAnalysisPage matches={matches} />}
          {page === 'ml' && <MlLabPage matches={matches} />}
          {page === 'predict' && <PredictionPage matches={matches} />}
        </div>
      </main>
    </>
  );

  return (
    <div className="min-h-screen flex bg-navy-950">
      {/* Sidebar (desktop) */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 border-r border-navy-700/60 bg-navy-900 fixed inset-y-0 z-30">
        <div className="flex items-center gap-3 px-5 h-16 shrink-0 border-b border-navy-700/60">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-pitch-500 text-navy-950">
            <Trophy size={20} strokeWidth={2.4} />
          </div>
          <div>
            <div className="text-sm font-bold text-white leading-tight">FootPredict AI</div>
            <div className="text-[11px] text-slate-500 leading-tight">Football Analytics</div>
          </div>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setPage(key)}
              className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${
                page === key
                  ? 'bg-pitch-500/15 text-pitch-300 border border-pitch-500/30'
                  : 'text-slate-400 hover:text-white hover:bg-navy-800 border border-transparent'
              }`}
            >
              <Icon size={18} className="shrink-0" />
              {label}
            </button>
          ))}
        </nav>
        <div className="px-5 py-4 border-t border-navy-700/60 text-xs text-slate-500">
          <div className="font-mono tabular-nums text-slate-400">{matches.length.toLocaleString()} matches loaded</div>
          <div className="mt-1">International results 1872 – 2026</div>
        </div>
      </aside>

      {/* Sidebar (mobile) */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setSidebarOpen(false)} />
          <aside className="relative flex flex-col w-64 bg-navy-900 border-r border-navy-700/60 z-50">
            <div className="flex items-center justify-between pr-3">
              <div className="flex items-center gap-3 px-5 h-16 border-b border-navy-700/60 flex-1">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-pitch-500 text-navy-950">
                  <Trophy size={20} strokeWidth={2.4} />
                </div>
                <span className="text-sm font-bold text-white">FootPredict AI</span>
              </div>
              <button onClick={() => setSidebarOpen(false)} className="p-2 text-slate-400 hover:text-white">
                <X size={20} />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  onClick={() => {
                    setPage(key);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    page === key
                      ? 'bg-pitch-500/15 text-pitch-300 border border-pitch-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-navy-800 border border-transparent'
                  }`}
                >
                  <Icon size={18} className="shrink-0" />
                  {label}
                </button>
              ))}
            </nav>
          </aside>
        </div>
      )}

      <div className="flex-1 lg:pl-60 flex flex-col min-h-screen">
        {loading ? (
          <div className="flex-1 flex items-center justify-center gap-3 text-slate-400">
            <Loader2 size={20} className="animate-spin" />
            Loading results.csv ({'~'}50,000 matches)...
          </div>
        ) : (
          content
        )}
      </div>
    </div>
  );
}
