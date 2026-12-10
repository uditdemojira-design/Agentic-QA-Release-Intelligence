import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Menu, RefreshCw, CircleDot } from 'lucide-react';
import { api } from './api/client';
import { Sidebar, NAV_ITEMS } from './components/Sidebar';
import { ToastContainer } from './components/Toast';
import { OverviewPage } from './pages/OverviewPage';
import { WorkflowPage } from './pages/WorkflowPage';
import { TestDesignPage } from './pages/TestDesignPage';
import { ApiTestingPage } from './pages/ApiTestingPage';
import { UiAutomationPage } from './pages/UiAutomationPage';
import { DefectsPage } from './pages/DefectsPage';
import { ReleaseReadinessPage } from './pages/ReleaseReadinessPage';
import { HistoryPage } from './pages/HistoryPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  const [activePage, setActivePage] = useState('overview');
  const [navFilter, setNavFilter] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState({ geminiConfigured: false, targetReachable: false });
  const [dashboard, setDashboard] = useState(null);
  const [activeRunId, setActiveRunId] = useState(() => {
    try {
      return localStorage.getItem('agentic_qa_active_run_id') || null;
    } catch {
      return null;
    }
  });
  const activeRunIdRef = useRef(activeRunId);
  const [loadingDash, setLoadingDash] = useState(true);
  const [toasts, setToasts] = useState([]);

  const updateActiveRunId = useCallback((id) => {
    activeRunIdRef.current = id;
    setActiveRunId(id);
    try {
      if (id) {
        localStorage.setItem('agentic_qa_active_run_id', id);
      } else {
        localStorage.removeItem('agentic_qa_active_run_id');
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const h = await api.getHealth();
      setHealth(h);
    } catch {
      // Backend unreachable
    }
  }, []);

  const refreshDashboard = useCallback(async (runIdOverride) => {
    try {
      const targetId = runIdOverride !== undefined ? runIdOverride : activeRunIdRef.current;
      const d = await api.getDashboard(targetId);
      setDashboard(d);
      if (d?.activeRun?.id && d.activeRun.id !== activeRunIdRef.current) {
        updateActiveRunId(d.activeRun.id);
      } else if (!d?.hasData && activeRunIdRef.current) {
        updateActiveRunId(null);
      }
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoadingDash(false);
    }
  }, [toast, updateActiveRunId]);

  useEffect(() => {
    refreshHealth();
    refreshDashboard();
  }, [refreshHealth, refreshDashboard]);

  const handleSelectRun = useCallback((id) => {
    updateActiveRunId(id);
    refreshDashboard(id);
  }, [updateActiveRunId, refreshDashboard]);

  const handleNavigate = useCallback((page, filter = null) => {
    setNavFilter(filter);
    setActivePage(page);
  }, []);

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activePage)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex">
      <Sidebar
        activePage={activePage}
        onNavigate={(page) => handleNavigate(page, null)}
        geminiConfigured={health.geminiConfigured}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-16 px-4 lg:px-6 border-b border-slate-800/80 bg-[#090E1A]/90 backdrop-blur-sm flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-slate-800/70 text-slate-300"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-100 truncate">
                Agentic QA Release Intelligence — {activeNavLabel}
              </h1>
              <p className="text-[11px] text-slate-400 truncate hidden sm:block">
                From Requirement to Release Decision • Powered by AI Agents & Playwright
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Target AUT status pill */}
            <div
              className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border ${
                health.targetReachable
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-red-500/10 text-red-400 border-red-500/30'
              }`}
              title={health.targetUrl || 'Target Application'}
            >
              <CircleDot className="w-3 h-3" />
              <span>{health.targetReachable ? 'AUT Online' : 'AUT Offline'}</span>
            </div>

            {/* Active Run Selector */}
            {dashboard?.runs?.length > 0 && (
              <select
                value={activeRunId || ''}
                onChange={(e) => handleSelectRun(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-[#0D1322] border border-slate-700 text-xs text-slate-200 max-w-[160px]"
              >
                {dashboard.runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.release_id}
                  </option>
                ))}
              </select>
            )}

            <button
              onClick={() => {
                refreshHealth();
                refreshDashboard();
              }}
              className="p-2 rounded-lg bg-[#0D1322] hover:bg-slate-800 border border-slate-700 text-slate-300"
              title="Refresh data"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {activePage === 'overview' && (
            <OverviewPage
              dashboard={dashboard}
              loading={loadingDash}
              onNavigate={handleNavigate}
              onSelectRun={handleSelectRun}
              geminiConfigured={health.geminiConfigured}
              toast={toast}
            />
          )}
          {activePage === 'workflow' && (
            <WorkflowPage
              activeRunId={activeRunId}
              onSelectRun={handleSelectRun}
              onRefreshDashboard={refreshDashboard}
              geminiConfigured={health.geminiConfigured}
              toast={toast}
              onNavigate={handleNavigate}
            />
          )}
          {activePage === 'test-design' && (
            <TestDesignPage
              activeRunId={activeRunId}
              onRefreshDashboard={refreshDashboard}
              geminiConfigured={health.geminiConfigured}
              toast={toast}
            />
          )}
          {activePage === 'api-testing' && (
            <ApiTestingPage
              activeRunId={activeRunId}
              onRefreshDashboard={refreshDashboard}
              initialStatusFilter={navFilter?.status}
              toast={toast}
            />
          )}
          {activePage === 'ui-automation' && (
            <UiAutomationPage
              activeRunId={activeRunId}
              onRefreshDashboard={refreshDashboard}
              initialStatusFilter={navFilter?.status}
              toast={toast}
            />
          )}
          {activePage === 'defects' && (
            <DefectsPage
              activeRunId={activeRunId}
              onRefreshDashboard={refreshDashboard}
              initialSeverityFilter={navFilter?.severity}
              toast={toast}
            />
          )}
          {activePage === 'release' && (
            <ReleaseReadinessPage
              activeRunId={activeRunId}
              onRefreshDashboard={refreshDashboard}
              toast={toast}
            />
          )}
          {activePage === 'history' && (
            <HistoryPage
              activeRunId={activeRunId}
              onSelectRun={handleSelectRun}
              onNavigate={handleNavigate}
              toast={toast}
            />
          )}
          {activePage === 'analytics' && <AnalyticsPage toast={toast} />}
          {activePage === 'settings' && (
            <SettingsPage onRefreshHealth={refreshHealth} toast={toast} />
          )}
        </main>
      </div>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
