import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Download,
  CheckCircle2,
  XCircle,
  Pencil,
  Trash2,
  Loader2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, LoadingSkeleton } from '../components/EmptyState';
import { ConfirmDialog } from '../components/ConfirmDialog';

export function TestDesignPage({ activeRunId, onRefreshDashboard, geminiConfigured, toast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [typeFilter, setTypeFilter] = useState('All');
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [generating, setGenerating] = useState(false);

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

  const isDesignRunning =
    generating || data?.run?.agent_states?.testDesign === 'Running';

  useEffect(() => {
    if (!activeRunId || !isDesignRunning) return;
    const timer = setInterval(() => {
      load();
      onRefreshDashboard();
    }, 2000);
    return () => clearInterval(timer);
  }, [activeRunId, isDesignRunning]);

  if (!activeRunId) {
    return (
      <EmptyState
        title="No Active Workflow Run"
        description="Create or select a workflow run in AI Workflow to design and approve test cases."
      />
    );
  }
  if (loading && !data) return <LoadingSkeleton rows={3} />;

  const testCases = data?.testCases || [];
  const filtered =
    typeFilter === 'All'
      ? testCases
      : testCases.filter((tc) => tc.test_type === typeFilter);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await api.runTestDesign(activeRunId, !geminiConfigured);
      if (res.ok) {
        toast(`Generated ${res.testCasesCount} test cases (${res.source})`, 'success');
      } else {
        toast(res.error || 'AI unavailable', 'warning');
      }
      await load();
      onRefreshDashboard();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleApproveSuite = async (decision) => {
    try {
      await api.approveDesign(activeRunId, { decision });
      toast(`Checkpoint 1: Test suite ${decision}`, decision === 'Approved' ? 'success' : 'warning');
      await load();
      onRefreshDashboard();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleSaveEdit = async () => {
    try {
      await api.updateTestCase(editing.id, editing);
      toast(`Updated ${editing.code}`, 'success');
      setEditing(null);
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleDelete = async () => {
    try {
      await api.deleteTestCase(deleteTarget.id);
      toast(`Deleted ${deleteTarget.code}`, 'success');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="enterprise-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Test Design Studio — {data?.run?.release_id}
          </h2>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl line-clamp-2">
            {data?.run?.requirement}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="px-3.5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            {generating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            Generate Test Cases
          </button>

          <button
            onClick={() => handleApproveSuite('Approved')}
            disabled={testCases.length === 0}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Approve Suite
          </button>

          <button
            onClick={() => handleApproveSuite('Rejected')}
            disabled={testCases.length === 0}
            className="px-3.5 py-2 rounded-lg bg-red-600/80 hover:bg-red-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <XCircle className="w-3.5 h-3.5" /> Reject
          </button>

          <a
            href={`/api/reports/${activeRunId}/test-cases?format=html`}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export HTML
          </a>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5">
          {['All', 'Positive', 'Negative', 'Boundary'].map((type) => (
            <button
              key={type}
              onClick={() => setTypeFilter(type)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                typeFilter === type
                  ? 'bg-blue-600/20 text-blue-300 border-blue-500/40'
                  : 'bg-[#0D1322] text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              {type}
            </button>
          ))}
        </div>
        <div className="text-xs text-slate-400">
          Showing {filtered.length} of {testCases.length} test cases
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No Test Cases Yet"
          description="Click 'Generate Test Cases' to invoke the Test Design Agent."
        />
      ) : (
        <div className="enterprise-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#090E1A] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold">ID</th>
                  <th className="py-3 px-4 font-semibold">Scenario</th>
                  <th className="py-3 px-4 font-semibold">Type</th>
                  <th className="py-3 px-4 font-semibold">Priority</th>
                  <th className="py-3 px-4 font-semibold">Feasibility</th>
                  <th className="py-3 px-4 font-semibold">Source</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((tc) => (
                  <tr key={tc.id} className="hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-mono text-cyan-400">{tc.code}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-100">{tc.scenario}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                        {tc.expected_result}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-300">{tc.test_type}</td>
                    <td className="py-3 px-4">
                      <StatusBadge value={tc.priority} />
                    </td>
                    <td className="py-3 px-4 text-slate-300">{tc.automation_feasibility}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[11px]">
                        {tc.source}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={tc.approval_status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => setEditing({ ...tc })}
                        className="p-1.5 rounded hover:bg-slate-700 text-slate-400 hover:text-blue-400 mr-1"
                        title="Edit"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setDeleteTarget(tc)}
                        className="p-1.5 rounded hover:bg-slate-700 text-slate-400 hover:text-red-400"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="enterprise-card max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">
                Edit Test Case — {editing.code}
              </h3>
              <button onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">Scenario</label>
                <input
                  value={editing.scenario}
                  onChange={(e) => setEditing({ ...editing, scenario: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Expected Result</label>
                <textarea
                  rows={2}
                  value={editing.expected_result}
                  onChange={(e) => setEditing({ ...editing, expected_result: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Type</label>
                  <select
                    value={editing.test_type}
                    onChange={(e) => setEditing({ ...editing, test_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
                  >
                    <option>Positive</option>
                    <option>Negative</option>
                    <option>Boundary</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Priority</label>
                  <select
                    value={editing.priority}
                    onChange={(e) => setEditing({ ...editing, priority: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
                  >
                    <option>Critical</option>
                    <option>High</option>
                    <option>Medium</option>
                    <option>Low</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-xs text-slate-200"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEdit}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Test Case"
        message={`Remove ${deleteTarget?.code}: "${deleteTarget?.scenario}" from this test suite?`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
