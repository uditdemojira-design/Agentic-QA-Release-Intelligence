import React, { useState, useEffect } from 'react';
import { Play, Download, Loader2, Image, ExternalLink, X, Square, Maximize2 } from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, LoadingSkeleton } from '../components/EmptyState';

export function UiAutomationPage({ activeRunId, onRefreshDashboard, initialStatusFilter, toast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter || 'all');
  const [screenshotModal, setScreenshotModal] = useState(null);
  const [imgError, setImgError] = useState(false);
  const [livePreviewSrc, setLivePreviewSrc] = useState('');
  const [expandedLivePreview, setExpandedLivePreview] = useState(false);

  useEffect(() => {
    if (initialStatusFilter) {
      setStatusFilter(initialStatusFilter);
    }
  }, [initialStatusFilter]);

  const load = async () => {
    if (!activeRunId) return;
    setLoading(true);
    try {
      const res = await api.getWorkflow(activeRunId);
      setData(res);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [activeRunId]);

  const isUiRunning = running || data?.run?.agent_states?.uiAutomation === 'Running';

  useEffect(() => {
    setLivePreviewSrc('');
  }, [activeRunId]);

  useEffect(() => {
    if (!activeRunId || !isUiRunning) return;
    const probeFrame = () => {
      const nextUrl = `/api/artifacts/runs/${activeRunId}/ui/live-latest.png?t=${Date.now()}`;
      const preloader = new window.Image();
      preloader.onload = () => setLivePreviewSrc(nextUrl);
      preloader.src = nextUrl;
    };
    probeFrame();
    const timer = setInterval(() => {
      load();
      onRefreshDashboard();
      probeFrame();
    }, 1500);
    return () => clearInterval(timer);
  }, [activeRunId, isUiRunning]);

  if (!activeRunId) {
    return (
      <EmptyState
        title="No Active Workflow Run"
        description="Start a workflow run in AI Workflow to execute Playwright UI E2E tests."
      />
    );
  }
  if (loading && !data) return <LoadingSkeleton rows={3} />;

  const uiTests = (data?.executions || []).filter((e) => e.suite_type === 'ui');
  const liveTests = data?.liveUiTests || [];
  const activeUiRows = isUiRunning && liveTests.length > 0 ? liveTests : uiTests;
  const filteredUiTests =
    statusFilter === 'all'
      ? activeUiRows
      : activeUiRows.filter((t) => String(t.status).toLowerCase() === statusFilter);
  const htmlReportUrl = `/api/artifacts/runs/${activeRunId}/ui/html-report/index.html`;

  const handleRun = async () => {
    setRunning(true);
    try {
      const res = await api.runUiSuite(activeRunId);
      toast(`UI E2E Suite: ${res.passed}/${res.total} passed`, res.failed > 0 ? 'warning' : 'success');
      await load();
      onRefreshDashboard();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="enterprise-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            UI Automation (Chromium E2E) — {data?.run?.release_id}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Playwright Page Object Model workflows against {data?.run?.target_url} with failure screenshots & traces
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleRun}
            disabled={isUiRunning}
            className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            {isUiRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            {isUiRunning ? 'Running Chromium E2E...' : 'Start E2E Execution'}
          </button>
          {isUiRunning && (
            <button
              onClick={async () => {
                await api.terminateWorkflow(activeRunId, 'UI execution stopped by QA Lead');
                setRunning(false);
                toast('UI execution stopped.', 'warning');
                await load();
                onRefreshDashboard();
              }}
              className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
            >
              <Square className="w-3.5 h-3.5 fill-current" /> Stop
            </button>
          )}

          {uiTests.length > 0 && (
            <a
              href={htmlReportUrl}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Playwright HTML Report
            </a>
          )}

          <a
            href={`/api/reports/${activeRunId}/ui?format=html`}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export
          </a>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex gap-1.5">
          {['all', 'passed', 'failed', 'skipped'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border capitalize ${
                statusFilter === st
                  ? 'bg-purple-600/20 text-purple-300 border-purple-500/40'
                  : 'bg-[#0D1322] text-slate-400 border-slate-800'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-400">
          {isUiRunning && (
            <span className="inline-flex items-center gap-1.5 text-purple-300 mr-3">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Live Chromium Execution...
            </span>
          )}
          Showing {filteredUiTests.length} of {activeUiRows.length} tests
        </span>
      </div>

      {(isUiRunning || livePreviewSrc) && (
        <div className="enterprise-card p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-purple-300 flex items-center gap-2">
              {isUiRunning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isUiRunning ? 'Live Chromium Browser Preview' : 'Last Captured Chromium Viewport'}
            </span>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-slate-400">
                {isUiRunning ? 'Updates automatically after each E2E step' : 'Execution completed'}
              </span>
              {livePreviewSrc && (
                <button
                  type="button"
                  onClick={() => setExpandedLivePreview(true)}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium inline-flex items-center gap-1"
                >
                  <Maximize2 className="w-3 h-3 text-cyan-400" /> Fullscreen View
                </button>
              )}
            </div>
          </div>
          {livePreviewSrc ? (
            <img
              src={livePreviewSrc}
              alt="Live Chromium Viewport"
              onClick={() => setExpandedLivePreview(true)}
              className="w-full max-h-72 object-contain rounded-lg border border-slate-800 bg-black cursor-pointer hover:border-purple-500/40 transition-colors"
              title="Click to expand fullscreen"
            />
          ) : (
            <div className="h-36 rounded-lg border border-slate-800 bg-[#070B14] flex flex-col items-center justify-center text-xs text-slate-400">
              <Loader2 className="w-5 h-5 text-purple-400 animate-spin mb-2" />
              Capturing initial Chromium viewport frame...
            </div>
          )}
        </div>
      )}

      {filteredUiTests.length === 0 ? (
        isUiRunning ? (
          <div className="enterprise-card p-10 flex flex-col items-center justify-center text-center">
            <Loader2 className="w-8 h-8 text-purple-400 animate-spin mb-3" />
            <h3 className="text-base font-semibold text-slate-100 mb-1">
              UI Automation Suite Running in Chromium...
            </h3>
            <p className="text-xs text-slate-400 max-w-md">
              Executing 10 Playwright E2E scenarios. Results, screenshots, and traces will appear here automatically as soon as the run finishes.
            </p>
          </div>
        ) : (
          <EmptyState
            title="No UI E2E Executions Found"
            description="Click 'Start E2E Execution' to run the Playwright browser tests or adjust your filter."
          />
        )
      ) : (
        <div className="enterprise-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#090E1A] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold">E2E Test Scenario</th>
                  <th className="py-3 px-4 font-semibold">Duration</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Details</th>
                  <th className="py-3 px-4 font-semibold text-right">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredUiTests.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-medium text-slate-100">{t.test_name}</td>
                    <td className="py-3 px-4 text-slate-400">
                      {(t.duration_ms / 1000).toFixed(2)}s
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={t.status} />
                    </td>
                    <td className="py-3 px-4 text-slate-300 max-w-md truncate">
                      {t.actual_result}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {t.screenshot_path && (
                        <button
                          onClick={() => {
                            setImgError(false);
                            setScreenshotModal(t);
                          }}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1"
                        >
                          <Image className="w-3.5 h-3.5 text-cyan-400" /> Screenshot
                        </button>
                      )}
                      {t.trace_path && (
                        <a
                          href={t.trace_path}
                          download
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5 text-purple-400" /> Trace
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {expandedLivePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="enterprise-card max-w-6xl w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {isUiRunning && <Loader2 className="w-4 h-4 text-purple-400 animate-spin" />}
                <h3 className="text-sm font-semibold text-slate-100">
                  Live Chromium Browser Preview — {data?.run?.release_id}
                </h3>
              </div>
              <button
                onClick={() => setExpandedLivePreview(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {livePreviewSrc && (
              <img
                src={livePreviewSrc}
                alt="Expanded Live Chromium Viewport"
                className="w-full rounded-lg border border-slate-800 max-h-[82vh] object-contain bg-black"
              />
            )}
          </div>
        </div>
      )}

      {screenshotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="enterprise-card max-w-4xl w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">
                Failure Evidence — {screenshotModal.test_name}
              </h3>
              <button
                onClick={() => setScreenshotModal(null)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {!imgError ? (
              <img
                src={screenshotModal.screenshot_path}
                alt={screenshotModal.test_name}
                onError={() => setImgError(true)}
                className="w-full rounded-lg border border-slate-800 max-h-[70vh] object-contain bg-black"
              />
            ) : (
              <div className="p-6 rounded-lg bg-[#090E1A] border border-slate-800 text-xs text-slate-400 text-center">
                Screenshot file is no longer on disk (artifacts were cleared or overwritten by a re-run).
              </div>
            )}
            {screenshotModal.error_details && (
              <pre className="p-3 rounded-lg bg-red-950/30 border border-red-500/30 text-red-200 text-[11px] overflow-x-auto max-h-36">
                {screenshotModal.error_details}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
