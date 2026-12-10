import React, { useState, useEffect } from 'react';
import {
  Bug,
  Download,
  CheckCircle2,
  XCircle,
  Loader2,
  X,
  Eye,
  Send,
  Ticket,
} from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, LoadingSkeleton } from '../components/EmptyState';

export function DefectsPage({ activeRunId, onRefreshDashboard, initialSeverityFilter, toast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [triaging, setTriaging] = useState(false);
  const [sevFilter, setSevFilter] = useState(initialSeverityFilter || 'All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selected, setSelected] = useState(null);
  const [reclassify, setReclassify] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedBug, setSelectedBug] = useState(null);
  const [bugTeam, setBugTeam] = useState('Frontend & Checkout Dev Team');
  const [bugNotes, setBugNotes] = useState('');
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [selected?.id, selectedBug?.id]);

  useEffect(() => {
    if (initialSeverityFilter) {
      setSevFilter(initialSeverityFilter);
    }
  }, [initialSeverityFilter]);

  const load = async () => {
    if (!activeRunId) return;
    setLoading(true);
    try {
      const res = await api.getWorkflow(activeRunId);
      setData(res);
      if (initialSeverityFilter && res?.defects?.length) {
        const match = res.defects.find((d) => d.severity === initialSeverityFilter);
        if (match) {
          setSelected(match);
          setReclassify(match.reclassified_to || match.classification);
          setNotes(match.reviewer_notes || '');
        }
      }
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [activeRunId]);

  const isTriageRunning =
    triaging || data?.run?.agent_states?.defectTriage === 'Running';

  useEffect(() => {
    if (!activeRunId || !isTriageRunning) return;
    const timer = setInterval(() => {
      load();
      onRefreshDashboard();
    }, 2000);
    return () => clearInterval(timer);
  }, [activeRunId, isTriageRunning]);

  if (!activeRunId) {
    return (
      <EmptyState
        title="No Active Workflow Run"
        description="Select a workflow run to inspect triaged defects."
      />
    );
  }
  if (loading && !data) return <LoadingSkeleton rows={3} />;

  const defects = data?.defects || [];
  const bugTickets = data?.bugTickets || [];
  const bugByDefectId = new Map(bugTickets.map((b) => [b.defect_id, b]));

  const filtered = defects.filter((d) => {
    if (sevFilter !== 'All' && d.severity !== sevFilter) return false;
    if (statusFilter !== 'All' && d.approval_status !== statusFilter) return false;
    return true;
  });

  const handleRunTriage = async () => {
    setTriaging(true);
    try {
      const res = await api.runDefectTriage(activeRunId);
      toast(`Defect Triage created ${res.defectsCreated} defect(s)`, 'success');
      await load();
      onRefreshDashboard();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setTriaging(false);
    }
  };

  const handleReviewDefect = async (approvalStatus) => {
    if (!selected) return;
    try {
      await api.updateDefect(selected.id, {
        approval_status: approvalStatus,
        reclassified_to: reclassify || null,
        reviewer_notes: notes,
      });
      toast(`Defect ${selected.id} marked ${approvalStatus}`, 'success');
      setSelected(null);
      await load();
      onRefreshDashboard();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleLogBug = async (defect) => {
    try {
      const bug = await api.logBugFromDefect(defect.id);
      toast(`Logged ${bug.id} — awaiting QA Lead approval before sending to Dev`, 'success');
      setSelected(null);
      setSelectedBug(bug);
      setBugTeam(bug.assigned_team);
      setBugNotes(bug.qa_approval_notes || '');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleBugDecision = async (decision) => {
    if (!selectedBug) return;
    try {
      const updated = await api.approveAndSendBug(selectedBug.id, {
        decision,
        assignedTeam: bugTeam,
        notes: bugNotes,
      });
      toast(
        `${updated.id}: ${decision}${decision === 'Approved & Sent to Developer' ? ` (${bugTeam})` : ''}`,
        decision === 'Approved & Sent to Developer' ? 'success' : 'warning'
      );
      setSelectedBug(null);
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleCompleteCheckpoint2 = async () => {
    try {
      await api.completeTriageReview(activeRunId, {
        comments: 'All triaged defects reviewed by QA Lead',
      });
      toast('Checkpoint 2 completed! Ready for Release Intelligence.', 'success');
      await load();
      onRefreshDashboard();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const parseSteps = (raw) => {
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [String(raw)];
    } catch {
      return raw ? [String(raw)] : [];
    }
  };

  return (
    <div className="space-y-5">
      <div className="enterprise-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Defect Intelligence & Bug Governance — {data?.run?.release_id}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            AI failure classification, Checkpoint 2 review, and Internal Bug Ticket approval before sending to Developer
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleRunTriage}
            disabled={triaging}
            className="px-3.5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            {triaging ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Bug className="w-3.5 h-3.5" />
            )}
            Run Triage Agent
          </button>
          <button
            onClick={handleCompleteCheckpoint2}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Checkpoint 2
          </button>
          <a
            href={`/api/reports/${activeRunId}/defects?format=html`}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export
          </a>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div className="flex flex-wrap gap-2">
          <select
            value={sevFilter}
            onChange={(e) => setSevFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#0D1322] border border-slate-800 text-xs text-slate-200"
          >
            <option value="All">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#0D1322] border border-slate-800 text-xs text-slate-200"
          >
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
        <span className="text-xs text-slate-400">{filtered.length} defect(s)</span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="No Defects Matching Filters"
          description="Either all tests passed in this run, or no defects match the selected filters."
        />
      ) : (
        <div className="enterprise-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#090E1A] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold">Defect ID</th>
                  <th className="py-3 px-4 font-semibold">Title</th>
                  <th className="py-3 px-4 font-semibold">Classification</th>
                  <th className="py-3 px-4 font-semibold">Severity</th>
                  <th className="py-3 px-4 font-semibold">Confidence</th>
                  <th className="py-3 px-4 font-semibold">Review</th>
                  <th className="py-3 px-4 font-semibold">Bug Ticket</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((d) => {
                  const existingBug = bugByDefectId.get(d.id);
                  return (
                    <tr key={d.id} className="hover:bg-slate-800/30">
                      <td className="py-3 px-4 font-mono text-cyan-400">{d.id}</td>
                      <td className="py-3 px-4 font-medium text-slate-100">{d.title}</td>
                      <td className="py-3 px-4">
                        <StatusBadge value={d.reclassified_to || d.classification} />
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge value={d.severity} />
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        {Math.round((d.confidence_score || 0) * 100)}%
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge value={d.approval_status} />
                      </td>
                      <td className="py-3 px-4">
                        {existingBug ? (
                          <button
                            onClick={() => {
                              setSelectedBug(existingBug);
                              setBugTeam(existingBug.assigned_team);
                              setBugNotes(existingBug.qa_approval_notes || '');
                            }}
                            className="px-2 py-0.5 rounded bg-purple-600/20 text-purple-300 border border-purple-500/30 font-mono hover:bg-purple-600/30"
                          >
                            {existingBug.id}
                          </button>
                        ) : (
                          <span className="text-slate-500">Not logged</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        {!existingBug && (
                          <button
                            onClick={() => handleLogBug(d)}
                            className="px-2.5 py-1 rounded bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 border border-blue-500/30 inline-flex items-center gap-1"
                          >
                            <Ticket className="w-3.5 h-3.5" /> Log Bug
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setSelected(d);
                            setReclassify(d.reclassified_to || d.classification);
                            setNotes(d.reviewer_notes || '');
                          }}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" /> Review
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Logged Bug Tickets Section (In-Dashboard Demo Tracker) */}
      <div className="enterprise-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Ticket className="w-4 h-4 text-purple-400" />
              Logged Bug Tickets (Internal Tracker — Approval Before Sending to Developer)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Self-contained bug tickets generated from verified failures. Click any ticket to review details and approve sending to the Developer team.
            </p>
          </div>
          <span className="text-xs text-slate-400">{bugTickets.length} ticket(s)</span>
        </div>

        {bugTickets.length === 0 ? (
          <div className="text-xs text-slate-400 p-4 rounded-lg bg-[#090E1A] border border-slate-800">
            No bug tickets logged yet. Click <strong>Log Bug</strong> on any defect above to create a structured bug ticket.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#090E1A] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Bug ID</th>
                  <th className="py-2.5 px-3 font-semibold">Defect</th>
                  <th className="py-2.5 px-3 font-semibold">Summary</th>
                  <th className="py-2.5 px-3 font-semibold">Assigned Team</th>
                  <th className="py-2.5 px-3 font-semibold">Ticket Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Inspect & Approve</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {bugTickets.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-3 font-mono font-bold text-purple-300">{b.id}</td>
                    <td className="py-2.5 px-3 font-mono text-cyan-400">{b.defect_id}</td>
                    <td className="py-2.5 px-3 text-slate-100 font-medium">{b.title}</td>
                    <td className="py-2.5 px-3 text-slate-300">{b.assigned_team}</td>
                    <td className="py-2.5 px-3">
                      <StatusBadge value={b.ticket_status} />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        onClick={() => {
                          setSelectedBug(b);
                          setBugTeam(b.assigned_team);
                          setBugNotes(b.qa_approval_notes || '');
                        }}
                        className="px-2.5 py-1 rounded bg-purple-600/20 hover:bg-purple-600/35 text-purple-200 border border-purple-500/30 inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" /> Open Bug
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Defect Details Drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70">
          <div className="w-full max-w-xl bg-[#0D1322] border-l border-slate-800 h-full overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <span className="text-xs font-mono text-cyan-400">{selected.id}</span>
                <h3 className="text-sm font-semibold text-slate-100 mt-0.5">{selected.title}</h3>
              </div>
              <button onClick={() => setSelected(null)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Description</div>
                <p className="text-slate-200">{selected.description}</p>
              </div>
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Expected vs Actual</div>
                <p className="text-emerald-300">Expected: {selected.expected_result}</p>
                <p className="text-red-300 mt-1">Actual: {selected.actual_result}</p>
              </div>
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Suggested Corrective Action</div>
                <p className="text-slate-200">{selected.suggested_action}</p>
              </div>
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Evidence Reference</div>
                {selected.evidence_ref?.startsWith('/api/artifacts/') &&
                selected.evidence_ref.endsWith('.png') &&
                !imgError ? (
                  <img
                    src={selected.evidence_ref}
                    alt="Failure screenshot"
                    onError={() => setImgError(true)}
                    className="rounded border border-slate-700 mt-1 max-h-52 object-contain"
                  />
                ) : (
                  <div className="text-[11px] text-slate-400 mt-1">
                    {imgError
                      ? 'Screenshot file is no longer on disk (suite was re-run or artifacts were cleared). Re-run UI Automation & Defect Triage to capture fresh screenshot.'
                      : selected.evidence_ref}
                  </div>
                )}
              </div>

              {!bugByDefectId.has(selected.id) && (
                <button
                  onClick={() => handleLogBug(selected)}
                  className="w-full py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 font-semibold text-white inline-flex items-center justify-center gap-2"
                >
                  <Ticket className="w-4 h-4" /> Log Bug Ticket (Demo Jira Preview)
                </button>
              )}

              {/* Human Review Controls */}
              <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-700 space-y-3">
                <h4 className="font-semibold text-slate-100">QA Lead Review (Checkpoint 2)</h4>
                <div>
                  <label className="text-slate-400 block mb-1">Classification</label>
                  <select
                    value={reclassify}
                    onChange={(e) => setReclassify(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
                  >
                    <option>Product Bug</option>
                    <option>Test Automation Issue</option>
                    <option>Environment Issue</option>
                    <option>Test Data Issue</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Reviewer Comments</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
                    placeholder="Add triage rationale..."
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleReviewDefect('Approved')}
                    className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-semibold text-white inline-flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Approve Defect
                  </button>
                  <button
                    onClick={() => handleReviewDefect('Rejected')}
                    className="flex-1 py-2 rounded-lg bg-red-600/80 hover:bg-red-500 font-semibold text-white inline-flex items-center justify-center gap-1.5"
                  >
                    <XCircle className="w-4 h-4" /> Reject / False Positive
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* In-Dashboard Bug Ticket Details & Dev Send Approval Drawer */}
      {selectedBug && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75">
          <div className="w-full max-w-xl bg-[#0D1322] border-l border-purple-500/30 h-full overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-purple-600/20 text-purple-300 border border-purple-500/30">
                    {selectedBug.id}
                  </span>
                  <StatusBadge value={selectedBug.ticket_status} />
                </div>
                <h3 className="text-sm font-semibold text-slate-100 mt-1.5">{selectedBug.title}</h3>
              </div>
              <button onClick={() => setSelectedBug(null)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800">
                  <div className="text-slate-400">Severity</div>
                  <div className="mt-1"><StatusBadge value={selectedBug.severity} /></div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800">
                  <div className="text-slate-400">Priority</div>
                  <div className="mt-1 font-semibold text-slate-100">{selectedBug.priority}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800">
                  <div className="text-slate-400">Classification</div>
                  <div className="mt-1"><StatusBadge value={selectedBug.classification} /></div>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Issue Summary</div>
                <p className="text-slate-200">{selectedBug.description}</p>
              </div>

              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Steps to Reproduce</div>
                <ol className="list-decimal list-inside space-y-1 text-slate-200">
                  {parseSteps(selectedBug.reproduction_steps).map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </div>

              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Expected vs Actual</div>
                <p className="text-emerald-300">Expected: {selectedBug.expected_result}</p>
                <p className="text-red-300 mt-1">Actual: {selectedBug.actual_result}</p>
              </div>

              {selectedBug.evidence_ref && (
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <div className="text-slate-400 font-semibold mb-1">Attached Evidence</div>
                  {selectedBug.evidence_ref.startsWith('/api/artifacts/') &&
                  selectedBug.evidence_ref.endsWith('.png') &&
                  !imgError ? (
                    <img
                      src={selectedBug.evidence_ref}
                      alt="Bug screenshot"
                      onError={() => setImgError(true)}
                      className="rounded border border-slate-700 mt-1 max-h-52 object-contain"
                    />
                  ) : (
                    <div className="text-[11px] text-slate-400 mt-1">
                      {imgError
                        ? 'Screenshot file is no longer on disk (suite was re-run or artifacts were cleared).'
                        : selectedBug.evidence_ref}
                    </div>
                  )}
                </div>
              )}

              {/* QA Lead Approval Gate before Sending to Developer */}
              <div className="p-4 rounded-xl bg-slate-900/80 border border-purple-500/30 space-y-3">
                <h4 className="font-semibold text-slate-100">
                  QA Lead Approval Before Sending to Developer
                </h4>
                <div>
                  <label className="text-slate-400 block mb-1">Target Developer Team</label>
                  <select
                    value={bugTeam}
                    onChange={(e) => setBugTeam(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
                  >
                    <option>Frontend & Checkout Dev Team</option>
                    <option>Backend / API Team</option>
                    <option>QA Automation Team</option>
                    <option>DevOps / Infra Team</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">QA Lead Notes for Developer</label>
                  <textarea
                    rows={2}
                    value={bugNotes}
                    onChange={(e) => setBugNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
                    placeholder="Add context or priority instructions for the developer..."
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleBugDecision('Approved & Sent to Developer')}
                    className="flex-1 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-semibold text-white inline-flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-4 h-4" /> Approve & Send to Dev
                  </button>
                  <button
                    onClick={() => handleBugDecision('Rejected / Closed')}
                    className="py-2.5 px-4 rounded-lg bg-red-600/80 hover:bg-red-500 font-semibold text-white inline-flex items-center justify-center gap-1.5"
                  >
                    <XCircle className="w-4 h-4" /> Reject
                  </button>
                </div>
                {selectedBug.sent_to_dev_at && (
                  <div className="text-[11px] text-emerald-400">
                    Sent to {selectedBug.assigned_team} at{' '}
                    {new Date(selectedBug.sent_to_dev_at).toLocaleString()}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
