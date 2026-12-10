import React, { useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { api } from '../api/client';
import { EmptyState, LoadingSkeleton } from '../components/EmptyState';

export function AnalyticsPage({ toast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await api.getAnalytics();
        setData(res);
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) return <LoadingSkeleton rows={3} />;
  if (!data || data.runHistory.length === 0) {
    return (
      <EmptyState
        title="No Analytics Available Yet"
        description="Run workflows to populate pass rate trends, API response times, and test stability."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Historical Pass Rate */}
        <div className="enterprise-card p-5">
          <h3 className="text-sm font-semibold text-slate-200 mb-3">
            Historical Pass Rate (%)
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.runHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="releaseId" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#090E1A',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                  itemStyle={{ color: '#F1F5F9' }}
                  labelStyle={{ color: '#94A3B8' }}
                />
                <Line
                  type="monotone"
                  dataKey="passRate"
                  name="Pass Rate %"
                  stroke="#10B981"
                  strokeWidth={2}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Avg API Response Time */}
        <div className="enterprise-card p-5">
          <h3 className="text-sm font-semibold text-slate-200 mb-3">
            Average API Response Time (ms) & Defects
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.runHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="releaseId" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#090E1A',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                  itemStyle={{ color: '#F1F5F9' }}
                  labelStyle={{ color: '#94A3B8' }}
                />
                <Bar dataKey="avgApiMs" name="Avg API (ms)" fill="#06B6D4" radius={[4, 4, 0, 0]} />
                <Bar dataKey="defects" name="Defects" fill="#EF4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Test Stability Table */}
      <div className="enterprise-card p-5">
        <h3 className="text-sm font-semibold text-slate-200 mb-3">
          Test Stability Across Runs
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#090E1A] text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Test Name</th>
                <th className="py-2.5 px-3 font-semibold">Suite</th>
                <th className="py-2.5 px-3 font-semibold">Runs</th>
                <th className="py-2.5 px-3 font-semibold">Passes</th>
                <th className="py-2.5 px-3 font-semibold">Failures</th>
                <th className="py-2.5 px-3 font-semibold">Stability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {data.stability.slice(0, 20).map((t, i) => (
                <tr key={i}>
                  <td className="py-2.5 px-3 font-medium text-slate-200">{t.testName}</td>
                  <td className="py-2.5 px-3 uppercase text-slate-400">{t.suiteType}</td>
                  <td className="py-2.5 px-3 text-slate-300">{t.runs}</td>
                  <td className="py-2.5 px-3 text-emerald-400">{t.passes}</td>
                  <td className="py-2.5 px-3 text-red-400">{t.fails}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-100">{t.stabilityPct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* AI Evaluation & Trust Log */}
      <div className="enterprise-card p-5">
        <h3 className="text-sm font-semibold text-slate-200 mb-3">
          AI Agent Evaluation & Latency Telemetry
        </h3>
        {data.aiEvaluations.length === 0 ? (
          <div className="text-xs text-slate-400">No AI agent invocations recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#090E1A] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Agent</th>
                  <th className="py-2.5 px-3 font-semibold">Model</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Latency</th>
                  <th className="py-2.5 px-3 font-semibold">Tokens (In/Out)</th>
                  <th className="py-2.5 px-3 font-semibold">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {data.aiEvaluations.slice(-15).reverse().map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 px-3 font-medium text-slate-200">{ev.agent_name}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-300">{ev.model}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={
                          ev.status === 'Success' ? 'text-emerald-400' : 'text-amber-400'
                        }
                      >
                        {ev.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">{ev.latency_ms} ms</td>
                    <td className="py-2.5 px-3 text-slate-400">
                      {ev.prompt_tokens} / {ev.output_tokens}
                    </td>
                    <td className="py-2.5 px-3 text-slate-400 max-w-xs truncate">{ev.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
