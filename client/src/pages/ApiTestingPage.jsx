import React, { useState, useEffect } from 'react';
import { Play, Download, Loader2, Eye, X, Square } from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, LoadingSkeleton } from '../components/EmptyState';

export function ApiTestingPage({ activeRunId, onRefreshDashboard, initialStatusFilter, toast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter || 'all');
  const [inspected, setInspected] = useState(null);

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

  const isApiRunning = running || data?.run?.agent_states?.apiTesting === 'Running';

  useEffect(() => {
    if (!activeRunId || !isApiRunning) return;
    const timer = setInterval(() => {
      load();
      onRefreshDashboard();
    }, 2000);
    return () => clearInterval(timer);
  }, [activeRunId, isApiRunning]);

  if (!activeRunId) {
    return (
      <EmptyState
        title="No Active Workflow Run"
        description="Start a workflow run in AI Workflow to execute Playwright API tests."
      />
    );
  }
  if (loading && !data) return <LoadingSkeleton rows={3} />;

  const apiTests = (data?.executions || []).filter((e) => e.suite_type === 'api');
  const liveApiTests = data?.liveApiTests || [];
  const activeApiRows = isApiRunning && liveApiTests.length > 0 ? liveApiTests : apiTests;
  const filtered =
    statusFilter === 'all'
      ? activeApiRows
      : activeApiRows.filter((t) => String(t.status).toLowerCase() === statusFilter);

  const handleRun = async () => {
    setRunning(true);
    try {
      const res = await api.runApiSuite(activeRunId);
      toast(`API Suite: ${res.passed}/${res.total} passed`, res.failed > 0 ? 'warning' : 'success');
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
            API Testing Suite — {data?.run?.release_id}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Playwright <code className="text-cyan-400">APIRequestContext</code> contract, auth, validation & error checks against {data?.run?.target_url}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleRun}
            disabled={isApiRunning}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            {isApiRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            {isApiRunning ? 'Running Playwright API...' : 'Execute API Suite'}
          </button>
          {isApiRunning && (
            <button
              onClick={async () => {
                await api.terminateWorkflow(activeRunId, 'API execution stopped by QA Lead');
                setRunning(false);
                toast('API execution stopped.', 'warning');
                await load();
                onRefreshDashboard();
              }}
              className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
            >
              <Square className="w-3.5 h-3.5 fill-current" /> Stop
            </button>
          )}
          <a
            href={`/api/reports/${activeRunId}/api?format=html`}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export Report
          </a>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex gap-1.5">
          {['all', 'passed', 'failed'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border capitalize ${
                statusFilter === st
                  ? 'bg-blue-600/20 text-blue-300 border-blue-500/40'
                  : 'bg-[#0D1322] text-slate-400 border-slate-800'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-400">
          {isApiRunning && (
            <span className="inline-flex items-center gap-1.5 text-blue-300 mr-3">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Live API Execution...
            </span>
          )}
          {activeApiRows.filter((t) => t.status === 'passed').length}/{activeApiRows.length} passed
        </span>
      </div>

      {filtered.length === 0 ? (
        isApiRunning ? (
          <div className="enterprise-card p-10 flex flex-col items-center justify-center text-center">
            <Loader2 className="w-8 h-8 text-blue-400 animate-spin mb-3" />
            <h3 className="text-base font-semibold text-slate-100 mb-1">
              Playwright API Suite Running...
            </h3>
            <p className="text-xs text-slate-400 max-w-md">
              Starting Playwright APIRequestContext against {data?.run?.target_url}. Live test rows will appear here automatically.
            </p>
          </div>
        ) : (
          <EmptyState
            title="No API Executions Found"
            description="Click 'Execute API Suite' to run the 15+ Playwright REST API tests."
          />
        )
      ) : (
        <div className="enterprise-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#090E1A] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold">Test Name</th>
                  <th className="py-3 px-4 font-semibold">Method</th>
                  <th className="py-3 px-4 font-semibold">Endpoint</th>
                  <th className="py-3 px-4 font-semibold">HTTP</th>
                  <th className="py-3 px-4 font-semibold">Duration</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Inspector</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-medium text-slate-100">{t.test_name}</td>
                    <td className="py-3 px-4 font-mono text-cyan-400">{t.method}</td>
                    <td className="py-3 px-4 font-mono text-slate-300">{t.endpoint}</td>
                    <td className="py-3 px-4 font-mono text-slate-200">{t.status_code ?? '-'}</td>
                    <td className="py-3 px-4 text-slate-400">{t.duration_ms} ms</td>
                    <td className="py-3 px-4">
                      <StatusBadge value={t.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => setInspected(t)}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" /> Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Request/Response Inspector Drawer */}
      {inspected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70">
          <div className="w-full max-w-xl bg-[#0D1322] border-l border-slate-800 h-full overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">{inspected.test_name}</h3>
                <div className="text-xs text-slate-400 font-mono mt-0.5">
                  {inspected.method} {inspected.endpoint} • HTTP {inspected.status_code} ({inspected.duration_ms}ms)
                </div>
              </div>
              <button onClick={() => setInspected(null)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Expected Result</div>
                <div className="text-slate-200">{inspected.expected_result}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Actual Result</div>
                <div className="text-slate-200">{inspected.actual_result}</div>
              </div>
              {inspected.error_details && (
                <div className="p-3 rounded-lg bg-red-950/30 border border-red-500/30">
                  <div className="text-red-300 font-semibold mb-1">Error Details</div>
                  <pre className="text-red-200 whitespace-pre-wrap text-[11px]">{inspected.error_details}</pre>
                </div>
              )}
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Request Payload</div>
                <pre className="text-slate-300 overflow-x-auto text-[11px]">
                  {inspected.request_payload || 'None'}
                </pre>
              </div>
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Response Payload</div>
                <pre className="text-slate-300 overflow-x-auto text-[11px]">
                  {inspected.response_payload || 'None'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
