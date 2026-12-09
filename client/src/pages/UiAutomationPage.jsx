import React, { useState, useEffect } from 'react';
import { Play, Download, Loader2, Image, ExternalLink, X } from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, LoadingSkeleton } from '../components/EmptyState';

export function UiAutomationPage({ activeRunId, onRefreshDashboard, toast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [screenshotModal, setScreenshotModal] = useState(null);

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
            disabled={running}
            className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            {running ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            {running ? 'Running Chromium E2E...' : 'Start E2E Execution'}
          </button>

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

      {uiTests.length === 0 ? (
        <EmptyState
          title="No UI E2E Executions Found"
          description="Click 'Start E2E Execution' to run the 10+ Playwright browser tests."
        />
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
                {uiTests.map((t) => (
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
                          onClick={() => setScreenshotModal(t)}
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
            <img
              src={screenshotModal.screenshot_path}
              alt={screenshotModal.test_name}
              className="w-full rounded-lg border border-slate-800 max-h-[70vh] object-contain bg-black"
            />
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
