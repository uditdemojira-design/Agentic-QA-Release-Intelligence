import React, { useState, useEffect } from 'react';
import { GitCompare, ArrowRight } from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, LoadingSkeleton } from '../components/EmptyState';

export function HistoryPage({ activeRunId, onSelectRun, onNavigate, toast }) {
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [runA, setRunA] = useState('');
  const [runB, setRunB] = useState('');
  const [comparison, setComparison] = useState(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const list = await api.getWorkflows();
        setRuns(list);
        if (list.length >= 2) {
          setRunA(list[1].id);
          setRunB(list[0].id);
        }
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const handleCompare = async () => {
    if (!runA || !runB || runA === runB) {
      toast('Select two different runs to compare', 'warning');
      return;
    }
    try {
      const res = await api.compareRuns(runA, runB);
      setComparison(res);
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  if (loading) return <LoadingSkeleton rows={3} />;
  if (runs.length === 0) {
    return (
      <EmptyState
        title="No Execution History"
        description="Execute at least one workflow run to view history and compare runs."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Run Comparison Bar */}
      <div className="enterprise-card p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <GitCompare className="w-5 h-5 text-cyan-400" />
              Compare Two Execution Runs
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Compare pass rates, failures, defects, and release verdicts side-by-side.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={runA}
              onChange={(e) => setRunA(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-[#070B14] border border-slate-700 text-xs text-slate-100"
            >
              <option value="">Baseline Run A</option>
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.release_id} ({r.passedTests}/{r.totalTests})
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-500">vs</span>
            <select
              value={runB}
              onChange={(e) => setRunB(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-[#070B14] border border-slate-700 text-xs text-slate-100"
            >
              <option value="">Target Run B</option>
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.release_id} ({r.passedTests}/{r.totalTests})
                </option>
              ))}
            </select>
            <button
              onClick={handleCompare}
              className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
            >
              Compare
            </button>
          </div>
        </div>

        {comparison && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
            <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs space-y-1">
              <div className="text-slate-400">Run A: {comparison.runA.run.release_id}</div>
              <div className="text-lg font-bold text-slate-100">
                {comparison.runA.passRate}% Pass
              </div>
              <div className="text-slate-400">
                {comparison.runA.passed} passed • {comparison.runA.failed} failed •{' '}
                {comparison.runA.defectCount} defect(s)
              </div>
              <StatusBadge value={comparison.runA.verdict} />
            </div>

            <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs space-y-1">
              <div className="text-slate-400">Run B: {comparison.runB.run.release_id}</div>
              <div className="text-lg font-bold text-slate-100">
                {comparison.runB.passRate}% Pass
              </div>
              <div className="text-slate-400">
                {comparison.runB.passed} passed • {comparison.runB.failed} failed •{' '}
                {comparison.runB.defectCount} defect(s)
              </div>
              <StatusBadge value={comparison.runB.verdict} />
            </div>

            <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs space-y-1.5">
              <div className="text-slate-400 font-semibold">Delta (B - A)</div>
              <div className="text-slate-200">
                Pass Rate:{' '}
                <strong
                  className={
                    comparison.deltas.passRateDelta >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }
                >
                  {comparison.deltas.passRateDelta >= 0 ? '+' : ''}
                  {comparison.deltas.passRateDelta}%
                </strong>
              </div>
              <div className="text-slate-200">
                Failed Tests:{' '}
                <strong>
                  {comparison.deltas.failedDelta >= 0 ? '+' : ''}
                  {comparison.deltas.failedDelta}
                </strong>
              </div>
              <div className="text-slate-200">
                Defects:{' '}
                <strong>
                  {comparison.deltas.defectDelta >= 0 ? '+' : ''}
                  {comparison.deltas.defectDelta}
                </strong>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Runs Table */}
      <div className="enterprise-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#090E1A] text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-3 px-4 font-semibold">Release ID</th>
                <th className="py-3 px-4 font-semibold">Started</th>
                <th className="py-3 px-4 font-semibold">Duration</th>
                <th className="py-3 px-4 font-semibold">Tests (P/F/S)</th>
                <th className="py-3 px-4 font-semibold">Defects</th>
                <th className="py-3 px-4 font-semibold">Verdict</th>
                <th className="py-3 px-4 font-semibold text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {runs.map((r) => (
                <tr
                  key={r.id}
                  className={`hover:bg-slate-800/30 ${
                    r.id === activeRunId ? 'bg-blue-950/20' : ''
                  }`}
                >
                  <td className="py-3 px-4 font-semibold text-slate-100">{r.release_id}</td>
                  <td className="py-3 px-4 text-slate-400">
                    {new Date(r.started_at).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-slate-300">
                    {Math.round((r.duration_ms || 0) / 1000)}s
                  </td>
                  <td className="py-3 px-4">
                    <span className="text-emerald-400">{r.passedTests}</span> /{' '}
                    <span className="text-red-400">{r.failedTests}</span> /{' '}
                    <span className="text-amber-400">{r.skippedTests}</span>
                  </td>
                  <td className="py-3 px-4 text-slate-200">{r.defectCount}</td>
                  <td className="py-3 px-4">
                    <StatusBadge value={r.verdict} />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      onClick={() => {
                        onSelectRun(r.id);
                        onNavigate('overview');
                      }}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-blue-600 text-slate-200 inline-flex items-center gap-1"
                    >
                      Load <ArrowRight className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
