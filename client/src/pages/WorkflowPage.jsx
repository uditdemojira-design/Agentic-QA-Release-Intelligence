import React, { useState, useEffect } from 'react';
import {
  Play,
  CheckCircle2,
  Loader2,
  Bot,
  ShieldCheck,
  Terminal,
  AlertCircle,
  FileText,
  X,
  ExternalLink,
  Square,
} from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { WorkflowPipeline } from '../components/WorkflowPipeline';
import { ConfirmDialog } from '../components/ConfirmDialog';

const DEFAULT_REQUIREMENT = `Verify OWASP Juice Shop core e-commerce release:
1. New user registration with email, password, and security question.
2. User authentication (valid login & invalid credential rejection).
3. Product catalog search and product details inspection.
4. Shopping basket operations (add item, update quantity, unauthorized access blocked).
5. End-to-end checkout flow (delivery address, delivery method, payment, order confirmation).`;

export function WorkflowPage({
  activeRunId,
  onSelectRun,
  onRefreshDashboard,
  geminiConfigured,
  toast,
  onNavigate,
}) {
  const [requirement, setRequirement] = useState(DEFAULT_REQUIREMENT);
  const [releaseId, setReleaseId] = useState('');
  const [runDetail, setRunDetail] = useState(null);
  const [busyStage, setBusyStage] = useState('');
  const [allowBaseline, setAllowBaseline] = useState(!geminiConfigured);
  const [inspectedAgent, setInspectedAgent] = useState(null);
  const [confirmTerminate, setConfirmTerminate] = useState(false);

  useEffect(() => {
    setAllowBaseline(!geminiConfigured);
  }, [geminiConfigured]);

  const loadRun = async (id) => {
    if (!id) return;
    try {
      const data = await api.getWorkflow(id);
      setRunDetail(data);
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadRun(activeRunId);
  }, [activeRunId]);

  // Auto-poll every 1.5s while any stage is actively running
  useEffect(() => {
    const isRunning = Boolean(busyStage) || runDetail?.run?.status === 'Running';
    if (!activeRunId || !isRunning) return;
    const timer = setInterval(() => {
      loadRun(activeRunId);
      onRefreshDashboard(activeRunId);
    }, 1500);
    return () => clearInterval(timer);
  }, [activeRunId, busyStage, runDetail?.run?.status]);

  const handleStartNewRun = async () => {
    setBusyStage('create');
    try {
      const created = await api.createWorkflow({
        requirement,
        releaseId: releaseId.trim() || undefined,
      });
      onSelectRun(created.id);
      toast(`Created ${created.release_id} — starting Test Design Agent...`, 'info');
      await loadRun(created.id);

      setBusyStage('design');
      const designRes = await api.runTestDesign(created.id, !geminiConfigured);
      if (designRes?.ok === false && designRes?.error) {
        toast(designRes.error, 'warning');
      } else {
        toast(
          `Test Design completed (${designRes.testCasesCount} cases). Review & approve at Checkpoint 1.`,
          'success'
        );
      }
      await loadRun(created.id);
      onRefreshDashboard(created.id);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusyStage('');
    }
  };

  const runStage = async (stageKey, fn, successMsg) => {
    if (!activeRunId || busyStage) return;
    setBusyStage(stageKey);
    try {
      const res = await fn(activeRunId);
      if (res?.ok === false && res?.error) {
        toast(res.error, 'warning');
      } else {
        toast(successMsg, 'success');
      }
      await loadRun(activeRunId);
      onRefreshDashboard();
    } catch (err) {
      toast(err.message, 'error');
      await loadRun(activeRunId);
    } finally {
      setBusyStage('');
    }
  };

  const runAutomatedPipeline = async () => {
    if (!activeRunId) return;
    setBusyStage('pipeline');
    try {
      toast('Running API Suite → UI Suite → Defect Triage...', 'info');
      const apiRes = await api.runApiSuite(activeRunId);
      await loadRun(activeRunId);
      if (apiRes?.terminated) return;

      const uiRes = await api.runUiSuite(activeRunId);
      await loadRun(activeRunId);
      if (uiRes?.terminated) return;

      const triageRes = await api.runDefectTriage(activeRunId);
      await loadRun(activeRunId);
      if (triageRes?.defectsCreated > 0) {
        onRefreshDashboard(activeRunId);
        toast(
          `Found ${triageRes.defectsCreated} defect(s). Review & confirm at Checkpoint 2.`,
          'warning'
        );
        return;
      }
      await api.evaluateRelease(activeRunId);
      await loadRun(activeRunId);
      onRefreshDashboard(activeRunId);
      toast('Pipeline completed! Ready for final QA Lead sign-off (Checkpoint 3).', 'success');
    } catch (err) {
      toast(err.message, 'error');
      await loadRun(activeRunId);
    } finally {
      setBusyStage('');
    }
  };

  const run = runDetail?.run;
  const states = run?.agent_states || {};
  const isActivelyRunning =
    Boolean(busyStage) ||
    run?.status === 'Running' ||
    Object.values(states).some((s) => s === 'Running');

  const handleTerminate = async () => {
    setConfirmTerminate(false);
    if (!activeRunId) return;
    try {
      await api.terminateWorkflow(activeRunId, 'Execution terminated by QA Lead');
      setBusyStage('');
      toast('Workflow execution terminated.', 'warning');
      await loadRun(activeRunId);
      onRefreshDashboard(activeRunId);
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Create New Workflow Run */}
      <div className="enterprise-card p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Bot className="w-5 h-5 text-purple-400" />
              Central AI Workflow Orchestrator
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Enter a business requirement to initialize an auditable QA lifecycle run.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Release ID (e.g. REL-2.0.0)"
              value={releaseId}
              onChange={(e) => setReleaseId(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-[#070B14] border border-slate-700 text-xs text-slate-100 w-44"
            />
            <button
              onClick={handleStartNewRun}
              disabled={Boolean(busyStage)}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5"
            >
              {busyStage === 'create' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              New Workflow Run
            </button>
            {states.testDesign === 'Completed' && !isActivelyRunning && (
              <button
                onClick={runAutomatedPipeline}
                disabled={Boolean(busyStage)}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                {busyStage === 'pipeline' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                {busyStage === 'pipeline' ? 'Running Pipeline...' : 'Run Full Pipeline'}
              </button>
            )}
            {isActivelyRunning && activeRunId && (
              <button
                onClick={() => setConfirmTerminate(true)}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Terminate Execution
              </button>
            )}
          </div>
        </div>

        <textarea
          rows={4}
          value={requirement}
          onChange={(e) => setRequirement(e.target.value)}
          className="w-full rounded-lg bg-[#070B14] border border-slate-800 p-3 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
          placeholder="Describe feature requirement and business flows..."
        />
      </div>

      {run && (
        <>
          <WorkflowPipeline
            agentStates={states}
            durationSec={Math.round((run.duration_ms || 0) / 1000)}
          />

          {!geminiConfigured && (
            <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/30 flex items-center justify-between gap-3 text-xs text-amber-200">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Groq AI API key is not configured. AI agents will report unavailable; you can enable the deterministic non-AI baseline for Test Design.
                </span>
              </div>
              <label className="flex items-center gap-2 shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowBaseline}
                  onChange={(e) => setAllowBaseline(e.target.checked)}
                />
                <span>Use non-AI baseline</span>
              </label>
            </div>
          )}

          {/* Stage Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
            <StageCard
              step="1"
              title="Test Design Agent"
              state={states.testDesign}
              busy={busyStage === 'design'}
              onStop={() => setConfirmTerminate(true)}
              onInspect={() =>
                setInspectedAgent({
                  key: 'testDesign',
                  title: 'Test Design Agent',
                  logMatch: 'Test Design',
                  targetPage: 'test-design',
                })
              }
              onRun={() =>
                runStage(
                  'design',
                  (id) => api.runTestDesign(id, allowBaseline),
                  'Test Design Agent completed. Review at Checkpoint 1.'
                )
              }
              checkpoint={
                states.testDesign === 'Awaiting Human Approval' && (
                  <div className="flex gap-1.5 mt-2">
                    <button
                      onClick={async () => {
                        await runStage(
                          'cp1',
                          (id) => api.approveDesign(id, { decision: 'Approved' }),
                          'Checkpoint 1 Approved! Starting automated execution...'
                        );
                        await runAutomatedPipeline();
                      }}
                      disabled={Boolean(busyStage)}
                      className="flex-1 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-[11px] font-semibold text-white"
                    >
                      Approve Suite
                    </button>
                    <button
                      onClick={() => onNavigate('test-design')}
                      className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200"
                    >
                      Inspect
                    </button>
                  </div>
                )
              }
            />

            <StageCard
              step="2"
              title="API Testing Agent"
              state={states.apiTesting}
              busy={busyStage === 'api' || (busyStage === 'pipeline' && states.apiTesting === 'Running')}
              disabled={states.testDesign !== 'Completed'}
              onStop={() => setConfirmTerminate(true)}
              onInspect={() =>
                setInspectedAgent({
                  key: 'apiTesting',
                  title: 'API Testing Agent',
                  logMatch: 'API Testing',
                  targetPage: 'api-testing',
                })
              }
              onRun={() =>
                runStage('api', api.runApiSuite, 'Playwright API suite execution finished.')
              }
            />

            <StageCard
              step="3"
              title="UI Automation Agent"
              state={states.uiAutomation}
              busy={busyStage === 'ui' || (busyStage === 'pipeline' && states.uiAutomation === 'Running')}
              disabled={states.testDesign !== 'Completed'}
              onStop={() => setConfirmTerminate(true)}
              onInspect={() =>
                setInspectedAgent({
                  key: 'uiAutomation',
                  title: 'UI Automation Agent',
                  logMatch: 'UI Automation',
                  targetPage: 'ui-automation',
                })
              }
              onRun={() =>
                runStage('ui', api.runUiSuite, 'Playwright UI E2E suite execution finished.')
              }
            />

            <StageCard
              step="4"
              title="Defect Triage Agent"
              state={states.defectTriage}
              busy={busyStage === 'triage' || (busyStage === 'pipeline' && states.defectTriage === 'Running')}
              disabled={
                states.apiTesting !== 'Completed' && states.uiAutomation !== 'Completed'
              }
              onStop={() => setConfirmTerminate(true)}
              onInspect={() =>
                setInspectedAgent({
                  key: 'defectTriage',
                  title: 'Defect Triage Agent',
                  logMatch: 'Defect Triage',
                  targetPage: 'defects',
                })
              }
              onRun={() =>
                runStage('triage', api.runDefectTriage, 'Defect Triage Agent finished.')
              }
              checkpoint={
                states.defectTriage === 'Awaiting Human Approval' && (
                  <div className="flex gap-1.5 mt-2">
                    <button
                      onClick={async () => {
                        await runStage(
                          'cp2',
                          (id) => api.completeTriageReview(id, {}),
                          'Checkpoint 2 Confirmed! Evaluating Release Gate...'
                        );
                        await runStage(
                          'release',
                          api.evaluateRelease,
                          'Release Readiness evaluated. Awaiting final sign-off.'
                        );
                      }}
                      disabled={Boolean(busyStage)}
                      className="flex-1 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-[11px] font-semibold text-white"
                    >
                      Confirm Triage
                    </button>
                    <button
                      onClick={() => onNavigate('defects')}
                      className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200"
                    >
                      Review
                    </button>
                  </div>
                )
              }
            />

            <StageCard
              step="5"
              title="Release Intelligence"
              state={states.releaseIntelligence}
              busy={busyStage === 'release' || (busyStage === 'pipeline' && states.releaseIntelligence === 'Running')}
              disabled={states.defectTriage === 'Pending'}
              onStop={() => setConfirmTerminate(true)}
              onInspect={() =>
                setInspectedAgent({
                  key: 'releaseIntelligence',
                  title: 'Release Intelligence Agent',
                  logMatch: 'Release Intelligence',
                  targetPage: 'release',
                })
              }
              onRun={() =>
                runStage(
                  'release',
                  api.evaluateRelease,
                  'Release Readiness evaluated. Awaiting final sign-off.'
                )
              }
              checkpoint={
                states.releaseIntelligence === 'Awaiting Human Approval' && (
                  <button
                    onClick={() => onNavigate('release')}
                    className="w-full mt-2 py-1.5 rounded bg-purple-600 hover:bg-purple-500 text-[11px] font-semibold text-white inline-flex items-center justify-center gap-1"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Final Sign-off
                  </button>
                )
              }
            />
          </div>

          {/* Agent Execution Logs */}
          <div className="enterprise-card p-5">
            <h3 className="text-sm font-semibold text-slate-200 mb-3 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-cyan-400" />
              Agent Execution Logs ({run.release_id})
            </h3>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {(runDetail.logs || []).map((log) => (
                <div
                  key={log.id}
                  className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800/80 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <StatusBadge value={log.status} />
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-200">{log.agent_name}: </span>
                      <span className="text-slate-300">{log.message}</span>
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-500 shrink-0">
                    {new Date(log.created_at).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
      {/* Per-Agent Live Execution & Logs Drawer */}
      {inspectedAgent && runDetail && (
        <AgentInspectorDrawer
          agent={inspectedAgent}
          runDetail={runDetail}
          onClose={() => setInspectedAgent(null)}
          onOpenFullPage={() => {
            const target = inspectedAgent.targetPage;
            setInspectedAgent(null);
            onNavigate(target);
          }}
        />
      )}

      <ConfirmDialog
        open={confirmTerminate}
        title="Terminate Workflow Execution"
        message={`Stop the currently running execution for ${run?.release_id || 'this workflow'}? Active Playwright test processes will be killed and the stage marked Failed.`}
        confirmLabel="Terminate Execution"
        variant="danger"
        onConfirm={handleTerminate}
        onCancel={() => setConfirmTerminate(false)}
      />
    </div>
  );
}

function StageCard({ step, title, state = 'Pending', busy, disabled, onRun, onStop, onInspect, checkpoint }) {
  const isRunning = busy || state === 'Running';
  return (
    <div className="enterprise-card p-4 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-mono text-slate-500">AGENT {step}</span>
          <StatusBadge value={state} />
        </div>
        <h4 className="text-sm font-semibold text-slate-100 mb-3">{title}</h4>
      </div>
      <div className="space-y-1.5">
        {isRunning ? (
          <button
            type="button"
            onClick={onStop}
            className="w-full py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Stop Execution
          </button>
        ) : (
          <button
            onClick={onRun}
            disabled={disabled}
            className="w-full py-2 rounded-lg bg-slate-800 hover:bg-blue-600 disabled:opacity-40 disabled:hover:bg-slate-800 text-xs font-semibold text-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            {state === 'Completed' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            {state === 'Completed' ? 'Re-run Stage' : 'Execute Stage'}
          </button>
        )}
        <button
          type="button"
          onClick={onInspect}
          className="w-full py-1.5 rounded-lg bg-[#090E1A] hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 inline-flex items-center justify-center gap-1.5"
        >
          <FileText className="w-3 h-3 text-cyan-400" /> View Logs & Execution
        </button>
        {checkpoint}
      </div>
    </div>
  );
}

function AgentInspectorDrawer({ agent, runDetail, onClose, onOpenFullPage }) {
  const logs = (runDetail.logs || []).filter((l) =>
    l.agent_name.toLowerCase().includes(agent.logMatch.toLowerCase())
  );
  const apiExecs = (runDetail.executions || []).filter((e) => e.suite_type === 'api');
  const uiExecs = (runDetail.executions || []).filter((e) => e.suite_type === 'ui');

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70">
      <div className="w-full max-w-xl bg-[#0D1322] border-l border-slate-800 h-full overflow-y-auto p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">{agent.title} — Live Execution & Logs</h3>
            <p className="text-xs text-slate-400 mt-0.5">{runDetail.run.release_id}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onOpenFullPage}
              className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white inline-flex items-center gap-1"
            >
              Open Full View <ExternalLink className="w-3 h-3" />
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-slate-200">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Agent Logs */}
        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
            Agent Activity Logs ({logs.length})
          </h4>
          {logs.length === 0 ? (
            <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-slate-400">
              No logs recorded for this agent yet.
            </div>
          ) : (
            logs.map((l) => (
              <div
                key={l.id}
                className="p-3 rounded-lg bg-[#070B14] border border-slate-800 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <StatusBadge value={l.status} />
                  <span className="text-[11px] text-slate-500">
                    {new Date(l.created_at).toLocaleTimeString()}
                  </span>
                </div>
                <div className="text-slate-200">{l.message}</div>
                {l.details && (
                  <pre className="text-[11px] text-slate-400 bg-slate-950 p-2 rounded overflow-x-auto max-h-40">
                    {l.details}
                  </pre>
                )}
              </div>
            ))
          )}
        </div>

        {/* Live Output Snapshot */}
        {agent.key === 'testDesign' && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Generated Test Cases ({runDetail.testCases?.length || 0})
            </h4>
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {(runDetail.testCases || []).map((tc) => (
                <div key={tc.id} className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs flex justify-between gap-2">
                  <span className="text-slate-200 truncate">
                    <code className="text-cyan-400 mr-1.5">{tc.code}</code>
                    {tc.scenario}
                  </span>
                  <StatusBadge value={tc.approval_status} />
                </div>
              ))}
            </div>
          </div>
        )}

        {agent.key === 'apiTesting' && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              API Test Executions ({apiExecs.length})
            </h4>
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {apiExecs.map((e) => (
                <div key={e.id} className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs flex justify-between items-center gap-2">
                  <span className="text-slate-200 truncate">
                    <code className="text-cyan-400 mr-1.5">{e.method}</code>
                    {e.endpoint}
                  </span>
                  <StatusBadge value={e.status} />
                </div>
              ))}
            </div>
          </div>
        )}

        {agent.key === 'uiAutomation' && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              UI E2E Executions ({uiExecs.length})
            </h4>
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {uiExecs.map((e) => (
                <div key={e.id} className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs flex justify-between items-center gap-2">
                  <span className="text-slate-200 truncate">{e.test_name}</span>
                  <StatusBadge value={e.status} />
                </div>
              ))}
            </div>
          </div>
        )}

        {agent.key === 'defectTriage' && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Triaged Defects ({runDetail.defects?.length || 0})
            </h4>
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {(runDetail.defects || []).map((d) => (
                <div key={d.id} className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs flex justify-between items-center gap-2">
                  <span className="text-slate-200 truncate">
                    <code className="text-cyan-400 mr-1.5">{d.id}</code>
                    {d.title}
                  </span>
                  <StatusBadge value={d.severity} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
