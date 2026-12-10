import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Download,
  Loader2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, LoadingSkeleton } from '../components/EmptyState';
import { ConfirmDialog } from '../components/ConfirmDialog';

export function ReleaseReadinessPage({ activeRunId, onRefreshDashboard, toast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [comments, setComments] = useState('');
  const [confirmDecision, setConfirmDecision] = useState(null);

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

  const isReleaseRunning =
    evaluating || data?.run?.agent_states?.releaseIntelligence === 'Running';

  useEffect(() => {
    if (!activeRunId || !isReleaseRunning) return;
    const timer = setInterval(() => {
      load();
      onRefreshDashboard();
    }, 2000);
    return () => clearInterval(timer);
  }, [activeRunId, isReleaseRunning]);

  if (!activeRunId) {
    return (
      <EmptyState
        title="No Active Workflow Run"
        description="Select or create a workflow run to evaluate Release Readiness."
      />
    );
  }
  if (loading && !data) return <LoadingSkeleton rows={3} />;

  const dec = data?.releaseDecision;
  const approvals = data?.approvals || [];

  const handleEvaluate = async () => {
    setEvaluating(true);
    try {
      await api.evaluateRelease(activeRunId);
      toast('Release Intelligence evaluation updated', 'success');
      await load();
      onRefreshDashboard();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setEvaluating(false);
    }
  };

  const handleSignOff = async () => {
    if (!confirmDecision) return;
    try {
      await api.approveRelease(activeRunId, {
        decision: confirmDecision,
        comments,
      });
      toast(`Final release decision recorded: ${confirmDecision}`, 'success');
      setConfirmDecision(null);
      setComments('');
      await load();
      onRefreshDashboard();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="enterprise-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Release Readiness & Governance — {data?.run?.release_id}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Deterministic Release Gate rules + Release Risk Radar + Mandatory QA Lead Sign-Off (Checkpoint 3)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleEvaluate}
            disabled={evaluating}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            {evaluating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" />
            )}
            Evaluate Release Gate
          </button>
          <a
            href={`/api/reports/${activeRunId}/release?format=pdf`}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" /> Download Release PDF
          </a>
          <a
            href={`/api/reports/${activeRunId}/ai-evaluation?format=pdf`}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-purple-400" /> Download AI Eval PDF
          </a>
        </div>
      </div>

      {!dec ? (
        <EmptyState
          title="Release Gate Not Evaluated Yet"
          description="Click 'Evaluate Release Gate' to run the Release Intelligence Agent."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Score & Verdict */}
            <div className="enterprise-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Deterministic Verdict</span>
                <StatusBadge value={dec.verdict} className="text-sm px-3 py-1 font-bold" />
              </div>
              <div>
                <div className="text-xs text-slate-400">Confidence Score</div>
                <div className="text-3xl font-bold text-slate-100 mt-0.5">
                  {dec.confidence_score}%
                </div>
              </div>
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <div className="text-xs font-semibold text-slate-300 mb-1">
                  Transparent Score Breakdown
                </div>
                {(dec.score_breakdown || []).map((b, i) => (
                  <div key={i} className="flex justify-between text-xs">
                    <span className="text-slate-400">{b.rule}</span>
                    <span
                      className={`font-mono font-semibold ${
                        b.delta > 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {b.delta > 0 ? `+${b.delta}` : b.delta}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Reasoning & Blockers */}
            <div className="enterprise-card p-5 lg:col-span-2 space-y-4">
              <h3 className="text-sm font-semibold text-slate-200">
                Release Recommendation Reasoning
              </h3>
              <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed bg-[#070B14] p-3.5 rounded-lg border border-slate-800">
                {dec.reasoning}
              </p>

              <div>
                <h4 className="text-xs font-semibold text-slate-300 mb-2">
                  Release Blockers ({dec.blockers?.length || 0})
                </h4>
                {!dec.blockers || dec.blockers.length === 0 ? (
                  <div className="text-xs text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> Zero blocking conditions
                  </div>
                ) : (
                  <div className="space-y-2">
                    {dec.blockers.map((bl, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-lg bg-red-950/30 border border-red-500/30 text-xs flex items-start gap-2"
                      >
                        <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold text-red-200">
                            [{bl.type}] {bl.title}
                          </div>
                          <div className="text-red-300/80">{bl.reason}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Release Risk Matrix */}
          <div className="enterprise-card p-5">
            <h3 className="text-sm font-semibold text-slate-200 mb-3 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              Release Risk Matrix ({dec.risk_radar?.length || 0})
            </h3>
            {!dec.risk_radar || dec.risk_radar.length === 0 ? (
              <div className="text-xs text-emerald-400">No active risks identified.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#090E1A] text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Category</th>
                      <th className="py-2.5 px-3 font-semibold">Severity</th>
                      <th className="py-2.5 px-3 font-semibold">Description & Impact</th>
                      <th className="py-2.5 px-3 font-semibold">Recommended Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {dec.risk_radar.map((r, i) => (
                      <tr key={i}>
                        <td className="py-2.5 px-3 font-medium text-slate-200">{r.category}</td>
                        <td className="py-2.5 px-3">
                          <StatusBadge value={r.severity} />
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">
                          <div>{r.description}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{r.businessImpact}</div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">{r.recommendedAction}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Checkpoint 3: Final Human Release Decision */}
          <div className="enterprise-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">
                Checkpoint 3: Mandatory QA Lead Release Decision
              </h3>
              <StatusBadge value={dec.human_status} />
            </div>
            <textarea
              rows={2}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Enter release sign-off comments, conditions, or rejection rationale..."
              className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-slate-100"
            />
            <div className="flex flex-wrap gap-2.5">
              <button
                onClick={() => setConfirmDecision('GO')}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" /> Approve GO
              </button>
              <button
                onClick={() => setConfirmDecision('GO WITH RISKS')}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <AlertTriangle className="w-4 h-4" /> Approve GO WITH RISKS
              </button>
              <button
                onClick={() => setConfirmDecision('NO-GO')}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <XCircle className="w-4 h-4" /> Reject (NO-GO)
              </button>
            </div>

            {approvals.length > 0 && (
              <div className="pt-3 border-t border-slate-800 space-y-1.5">
                <div className="text-xs font-semibold text-slate-400">Audit Trail</div>
                {approvals.map((a) => (
                  <div key={a.id} className="text-xs text-slate-300 flex justify-between">
                    <span>
                      <strong>{a.checkpoint}</strong> → {a.human_decision} ({a.reviewer_name})
                      {a.comments ? `: "${a.comments}"` : ''}
                    </span>
                    <span className="text-slate-500">
                      {new Date(a.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(confirmDecision)}
        title="Confirm Final Release Decision"
        message={`Record final QA Lead decision as "${confirmDecision}" for ${data?.run?.release_id}? This action is audited in SQLite.`}
        confirmLabel={`Confirm ${confirmDecision}`}
        variant={confirmDecision === 'NO-GO' ? 'danger' : 'primary'}
        onConfirm={handleSignOff}
        onCancel={() => setConfirmDecision(null)}
      />
    </div>
  );
}
