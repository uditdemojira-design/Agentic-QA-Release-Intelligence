import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FlaskConical,
  MinusCircle,
  Clock,
  ShieldAlert,
  ArrowRight,
  Activity,
  ExternalLink,
  Play,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { api } from '../api/client';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { MetricCard } from '../components/MetricCard';
import { WorkflowPipeline } from '../components/WorkflowPipeline';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, LoadingSkeleton } from '../components/EmptyState';

const QUICK_REQUIREMENT = `Verify OWASP Juice Shop core e-commerce release:
1. New user registration with email, password, and security question.
2. User authentication (valid login & invalid credential rejection).
3. Product catalog search and product details inspection.
4. Shopping basket operations (add item, update quantity, unauthorized access blocked).
5. End-to-end checkout flow (delivery address, delivery method, payment, order confirmation).`;

export function OverviewPage({
  dashboard,
  loading,
  onNavigate,
  onSelectRun,
  geminiConfigured,
  toast,
}) {
  const [launching, setLaunching] = useState(false);
  const [rerunning, setRerunning] = useState(false);

  const handleRerunCurrent = async (e) => {
    e?.stopPropagation();
    if (rerunning || !activeRun?.id) return;
    setRerunning(true);
    try {
      toast?.(`Re-running ${activeRun.release_id} — opening AI Workflow...`, 'info');
      onNavigate('workflow');
      await api.runApiSuite(activeRun.id);
      await api.runUiSuite(activeRun.id);
      const tr = await api.runDefectTriage(activeRun.id);
      if (!tr?.defectsCreated) {
        await api.evaluateRelease(activeRun.id);
      }
    } catch (err) {
      toast?.(err.message, 'error');
    } finally {
      setRerunning(false);
    }
  };

  const handleQuickLaunch = async (e) => {
    e?.stopPropagation();
    if (launching) return;
    setLaunching(true);
    try {
      const created = await api.createWorkflow({ requirement: QUICK_REQUIREMENT });
      onSelectRun(created.id);
      toast?.(`Started ${created.release_id} — redirecting to AI Workflow...`, 'info');
      onNavigate('workflow');
      api.runTestDesign(created.id, !geminiConfigured).catch(() => {});
    } catch (err) {
      toast?.(err.message, 'error');
    } finally {
      setLaunching(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;

  if (!dashboard || !dashboard.hasData) {
    return (
      <EmptyState
        icon={FlaskConical}
        title="No Workflow Runs Executed Yet"
        description="Start your first Agentic QA workflow to generate test cases, execute real Playwright API & UI tests against OWASP Juice Shop, triage failures, and compute Release Readiness."
        action={
          <button
            onClick={() => onNavigate('workflow')}
            className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-medium text-white inline-flex items-center gap-2"
          >
            Launch AI Workflow <ArrowRight className="w-4 h-4" />
          </button>
        }
      />
    );
  }

  const {
    activeRun,
    runs,
    metrics,
    defectSummary,
    agentStates,
    releaseDecision,
    riskRadar,
    trends,
    recentActivity,
    evidenceSamples,
  } = dashboard;

  const verdict = releaseDecision?.verdict || 'Pending';
  const confidence = releaseDecision?.confidence_score ?? 0;
  const durationSec = Math.round((activeRun.duration_ms || 0) / 1000);

  const bannerTheme =
    verdict === 'GO'
      ? 'from-emerald-950/70 via-[#0D1A1C] to-[#0D1322] border-emerald-500/35'
      : verdict === 'NO-GO'
      ? 'from-red-950/70 via-[#1A0D14] to-[#0D1322] border-red-500/35'
      : 'from-amber-950/60 via-[#19150D] to-[#0D1322] border-amber-500/35';

  const execPieData = [
    { name: 'Passed', value: metrics.passedTests, color: '#10B981' },
    { name: 'Failed', value: metrics.failedTests, color: '#EF4444' },
    { name: 'Skipped', value: metrics.skippedTests, color: '#F59E0B' },
  ].filter((d) => d.value > 0);

  const defectPieData = [
    { name: 'Critical', value: defectSummary.critical, color: '#EF4444' },
    { name: 'High', value: defectSummary.high, color: '#F97316' },
    { name: 'Medium', value: defectSummary.medium, color: '#F59E0B' },
    { name: 'Low', value: defectSummary.low, color: '#06B6D4' },
  ].filter((d) => d.value > 0);

  const apiPct =
    metrics.apiCount > 0 ? Math.round((metrics.apiPassed / metrics.apiCount) * 100) : 0;
  const uiPct =
    metrics.uiCount > 0 ? Math.round((metrics.uiPassed / metrics.uiCount) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* A. Release Status Banner */}
      <div
        onClick={() => onNavigate('release')}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && onNavigate('release')}
        className={`rounded-xl border bg-gradient-to-r p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5 cursor-pointer hover:brightness-110 transition-all ${bannerTheme}`}
        title="Click to open Release Readiness & Sign-off"
      >
        <div className="flex items-center gap-4">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border ${
              verdict === 'GO'
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                : verdict === 'NO-GO'
                ? 'bg-red-500/20 border-red-500/40 text-red-400'
                : 'bg-amber-500/20 border-amber-500/40 text-amber-400'
            }`}
          >
            {verdict === 'GO' ? (
              <CheckCircle2 className="w-7 h-7" />
            ) : verdict === 'NO-GO' ? (
              <XCircle className="w-7 h-7" />
            ) : (
              <AlertTriangle className="w-7 h-7" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-900/80 border border-slate-700 text-slate-300">
                {activeRun.release_id}
              </span>
              <h2 className="text-lg font-bold text-slate-100">
                {verdict === 'GO'
                  ? 'Release Ready!'
                  : verdict === 'NO-GO'
                  ? 'Release Blocked'
                  : 'Proceed With Caution'}
              </h2>
              <StatusBadge value={activeRun.status} />
            </div>
            <p className="text-sm text-slate-300 mt-1">
              {verdict === 'NO-GO' && releaseDecision?.blockers?.length
                ? `${releaseDecision.blockers.length} release blocker(s) found — resolve before production release.`
                : verdict === 'GO WITH RISKS' &&
                  defectSummary.critical === 0 &&
                  defectSummary.high === 0 &&
                  (defectSummary.medium > 0 || defectSummary.low > 0)
                ? `Non-blocking ${defectSummary.medium} Medium / ${defectSummary.low} Low issue(s) found — safe to release with monitoring.`
                : verdict === 'GO WITH RISKS'
                ? `${metrics.passedTests}/${metrics.totalTests} passed with non-blocking warnings — review before sign-off.`
                : metrics.totalTests > 0
                ? `All critical checks passed (${metrics.passedTests}/${metrics.totalTests}) with zero blocking defects.`
                : 'Workflow initialized. Execute test suites to compute release verdict.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-6 items-center">
          <div>
            <div className="text-xs text-slate-400 mb-1">Recommendation</div>
            <StatusBadge value={verdict} className="text-sm px-3 py-1 font-bold" />
          </div>
          <div>
            <div className="text-xs text-slate-400 mb-1">Confidence Score</div>
            <div className="text-xl font-bold text-slate-100">{confidence}%</div>
            <div className="w-24 h-1.5 bg-slate-800 rounded-full overflow-hidden mt-1">
              <div
                className={`h-full rounded-full ${
                  confidence >= 85
                    ? 'bg-emerald-500'
                    : confidence >= 60
                    ? 'bg-amber-500'
                    : 'bg-red-500'
                }`}
                style={{ width: `${confidence}%` }}
              />
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400 mb-1">Execution</div>
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
              <Clock className="w-4 h-4 text-cyan-400" />
              {durationSec}s
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {new Date(activeRun.started_at).toLocaleString()}
            </div>
          </div>
          <div className="col-span-3 lg:col-span-1 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={handleRerunCurrent}
              disabled={rerunning || launching}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-semibold text-slate-100 border border-slate-600 inline-flex items-center gap-1.5 whitespace-nowrap"
              title={`Re-run execution for ${activeRun.release_id}`}
            >
              {rerunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
              )}
              {rerunning ? 'Re-running...' : `Re-run ${activeRun.release_id}`}
            </button>
            <button
              type="button"
              onClick={handleQuickLaunch}
              disabled={launching || rerunning}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5 shadow-lg shadow-blue-950/40 whitespace-nowrap"
              title="Trigger a new Agentic QA run and open AI Workflow"
            >
              {launching ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              {launching ? 'Starting...' : 'Trigger New QA Run'}
            </button>
          </div>
        </div>
      </div>

      {/* B. Execution Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard
          title="Total Tests"
          value={metrics.totalTests}
          subtitle={`${metrics.apiCount} API • ${metrics.uiCount} UI`}
          icon={FlaskConical}
          accent="blue"
          onClick={() => onNavigate('api-testing', { status: 'all' })}
        />
        <MetricCard
          title="Passed"
          value={metrics.passedTests}
          subtitle={`${metrics.passRate}% pass rate`}
          icon={CheckCircle2}
          accent="green"
          onClick={() => onNavigate('api-testing', { status: 'passed' })}
        />
        <MetricCard
          title="Failed"
          value={metrics.failedTests}
          subtitle={`${defectSummary.total} triaged defect(s)`}
          icon={XCircle}
          accent="red"
          onClick={() =>
            defectSummary.total > 0
              ? onNavigate('defects')
              : onNavigate(metrics.uiPassed < metrics.uiCount ? 'ui-automation' : 'api-testing', { status: 'failed' })
          }
        />
        <MetricCard
          title="Skipped"
          value={metrics.skippedTests}
          subtitle={`Human gate: ${releaseDecision?.human_status || 'Pending'}`}
          icon={MinusCircle}
          accent="amber"
          onClick={() => onNavigate('ui-automation', { status: 'skipped' })}
        />
      </div>

      {/* C & D. Execution Overview, Suite Breakdown, Defects by Severity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Execution Overview Donut */}
        <div className="enterprise-card p-5">
          <h3 className="text-sm font-semibold text-slate-200 mb-3">
            Execution Overview
          </h3>
          {metrics.totalTests === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-slate-500">
              No test executions recorded for this run yet.
            </div>
          ) : (
            <div className="flex items-center gap-4">
              <div className="w-36 h-36">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={execPieData}
                      dataKey="value"
                      innerRadius={38}
                      outerRadius={58}
                      paddingAngle={3}
                    >
                      {execPieData.map((entry, i) => (
                        <Cell key={i} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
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
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 text-xs flex-1">
                <button
                  type="button"
                  onClick={() => onNavigate('api-testing', { status: 'passed' })}
                  className="w-full flex items-center justify-between px-2 py-1 rounded hover:bg-slate-800/60 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    Passed
                  </span>
                  <span className="font-semibold text-slate-100">
                    {metrics.passedTests} ({metrics.passRate}%)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(
                      metrics.uiPassed < metrics.uiCount ? 'ui-automation' : 'api-testing',
                      { status: 'failed' }
                    )
                  }
                  className="w-full flex items-center justify-between px-2 py-1 rounded hover:bg-slate-800/60 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
                    Failed
                  </span>
                  <span className="font-semibold text-slate-100">
                    {metrics.failedTests}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('ui-automation', { status: 'skipped' })}
                  className="w-full flex items-center justify-between px-2 py-1 rounded hover:bg-slate-800/60 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                    Skipped
                  </span>
                  <span className="font-semibold text-slate-100">
                    {metrics.skippedTests}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Suite Breakdown */}
        <div className="enterprise-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-200">
              Suite Breakdown
            </h3>
            <div className="flex gap-1.5">
              <button
                onClick={() => onNavigate('api-testing')}
                className="text-xs px-2.5 py-1 rounded bg-blue-600/20 text-blue-300 border border-blue-500/30 hover:bg-blue-600/30"
              >
                API
              </button>
              <button
                onClick={() => onNavigate('ui-automation')}
                className="text-xs px-2.5 py-1 rounded bg-purple-600/20 text-purple-300 border border-purple-500/30 hover:bg-purple-600/30"
              >
                UI
              </button>
            </div>
          </div>

          <div className="space-y-3 my-auto">
            <button
              type="button"
              onClick={() => onNavigate('api-testing', { status: 'all' })}
              className="w-full text-left p-2 rounded-lg hover:bg-slate-800/50 transition-colors cursor-pointer"
            >
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300 font-medium">API Tests (Playwright)</span>
                <span className="text-slate-200 font-semibold">
                  {metrics.apiPassed}/{metrics.apiCount} ({apiPct}%)
                </span>
              </div>
              <div className="h-2.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-500 rounded-full transition-all"
                  style={{ width: `${apiPct}%` }}
                />
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ui-automation', { status: 'all' })}
              className="w-full text-left p-2 rounded-lg hover:bg-slate-800/50 transition-colors cursor-pointer"
            >
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300 font-medium">UI E2E Tests (Chromium)</span>
                <span className="text-slate-200 font-semibold">
                  {metrics.uiPassed}/{metrics.uiCount} ({uiPct}%)
                </span>
              </div>
              <div className="h-2.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-purple-500 rounded-full transition-all"
                  style={{ width: `${uiPct}%` }}
                />
              </div>
            </button>
          </div>
        </div>

        {/* Defects by Severity */}
        <div className="enterprise-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-200">
              Defects by Severity
            </h3>
            <span className="text-xs text-slate-400">
              Open: {defectSummary.open} • Approved: {defectSummary.approved}
            </span>
          </div>
          {defectSummary.total === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center text-xs text-emerald-400">
              <CheckCircle2 className="w-7 h-7 mb-1.5 opacity-80" />
              Zero defects recorded in this run
            </div>
          ) : (
            <div className="flex items-center gap-4">
              <div className="w-36 h-36">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={defectPieData}
                      dataKey="value"
                      innerRadius={38}
                      outerRadius={58}
                      paddingAngle={3}
                    >
                      {defectPieData.map((entry, i) => (
                        <Cell key={i} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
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
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1 text-xs flex-1">
                {[
                  { label: 'Critical', count: defectSummary.critical, color: 'text-red-400' },
                  { label: 'High', count: defectSummary.high, color: 'text-orange-400' },
                  { label: 'Medium', count: defectSummary.medium, color: 'text-amber-400' },
                  { label: 'Low', count: defectSummary.low, color: 'text-cyan-400' },
                ].map((sev) => (
                  <button
                    key={sev.label}
                    type="button"
                    onClick={() => onNavigate('defects', { severity: sev.label })}
                    className="w-full flex justify-between items-center px-2 py-1 rounded hover:bg-slate-800/60 transition-colors cursor-pointer"
                    title={`Inspect ${sev.label} defects`}
                  >
                    <span className={sev.color}>{sev.label}</span>
                    <span className="font-semibold text-slate-100">{sev.count} →</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* E. Workflow Progress */}
      <WorkflowPipeline agentStates={agentStates} durationSec={durationSec} onNavigate={onNavigate} />

      {/* F. Recent Runs, Execution Trend & Release Recommendation Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Recent Test Runs */}
        <div className="enterprise-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-200">Recent Test Runs</h3>
            <button
              onClick={() => onNavigate('history')}
              className="text-xs text-blue-400 hover:text-blue-300"
            >
              View All →
            </button>
          </div>
          <div className="space-y-2.5">
            {runs.slice(0, 4).map((r) => (
              <button
                key={r.id}
                onClick={() => onSelectRun(r.id)}
                className={`w-full text-left p-3 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                  r.id === activeRun.id
                    ? 'bg-blue-950/30 border-blue-500/40'
                    : 'bg-[#090E1A] border-slate-800/80 hover:border-slate-700'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100 truncate">
                    {r.release_id}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Passed: {r.passedTests} | Failed: {r.failedTests}
                  </div>
                </div>
                <StatusBadge value={r.verdict} />
              </button>
            ))}
          </div>
        </div>

        {/* Execution Trends */}
        <div className="enterprise-card p-5">
          <h3 className="text-sm font-semibold text-slate-200 mb-3">
            Execution Trend (Actual Runs)
          </h3>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trends}>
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
                <Bar dataKey="passed" name="Passed" fill="#10B981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="failed" name="Failed" fill="#EF4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Release Recommendation Details */}
        <div className="enterprise-card p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-200 mb-3">
              Release Recommendation Details
            </h3>
            <div className="flex items-center gap-2.5 mb-2">
              <StatusBadge value={verdict} className="text-xs px-2.5 py-1" />
              <span className="text-xs text-slate-400">
                Sign-off: <strong className="text-slate-200">{releaseDecision?.human_status || 'Pending'}</strong>
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed line-clamp-5 whitespace-pre-line">
              {releaseDecision?.reasoning}
            </p>
          </div>
          <button
            onClick={() => onNavigate('release')}
            className="mt-4 w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5"
          >
            View Detailed Release Report <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* G & H. Recent Activity + Release Risk Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Activity & Evidence */}
        <div className="enterprise-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              Recent Activity & Evidence
            </h3>
            <button
              onClick={() => onNavigate('workflow')}
              className="text-xs text-blue-400 hover:text-blue-300"
            >
              Agent Logs →
            </button>
          </div>
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {recentActivity.map((log) => (
              <div
                key={log.id}
                className="flex items-start justify-between gap-3 p-2.5 rounded-lg bg-[#090E1A] border border-slate-800/70 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-slate-200">{log.agent_name}</span>
                  <span className="text-slate-400"> — {log.message}</span>
                </div>
                <span className="text-[11px] text-slate-500 shrink-0">
                  {new Date(log.created_at).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>

          {evidenceSamples?.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-800/80 grid grid-cols-2 gap-2.5">
              {evidenceSamples.slice(0, 2).map((ev) => (
                <div
                  key={ev.id}
                  className="p-2.5 rounded-lg bg-[#090E1A] border border-slate-800/80 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-200 truncate">
                      {ev.testName}
                    </div>
                    <div className="text-[10px] text-slate-500 uppercase">
                      {ev.suiteType} • {ev.status}
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      onNavigate(ev.suiteType === 'api' ? 'api-testing' : 'ui-automation')
                    }
                    className="text-blue-400 hover:text-blue-300 shrink-0"
                    title="Inspect evidence"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Release Risk Radar */}
        <div className="enterprise-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              Release Risk Radar
            </h3>
            <span className="text-xs text-slate-400">
              {riskRadar?.length || 0} risk(s) detected
            </span>
          </div>
          {!riskRadar || riskRadar.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center text-xs text-emerald-400">
              <CheckCircle2 className="w-7 h-7 mb-1.5 opacity-80" />
              No release risks detected by deterministic radar
            </div>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {riskRadar.map((risk, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg bg-[#090E1A] border border-slate-800/80"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-semibold text-slate-200">
                      {risk.category}
                    </span>
                    <StatusBadge value={risk.severity} />
                  </div>
                  <p className="text-xs text-slate-300">{risk.description}</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    <strong>Action:</strong> {risk.recommendedAction}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
