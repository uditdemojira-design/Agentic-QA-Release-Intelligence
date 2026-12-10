import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { config } from './config.js';
import { getDb, getSettingsMap, updateSettingsMap } from './db/database.js';
import { isGeminiConfigured, getActiveAiProvider } from './services/geminiClient.js';
import { evaluateDeterministicReleaseGate } from './services/releaseRules.js';
import { buildReport } from './services/reportGenerator.js';
import {
  createWorkflowRun,
  executeTestDesignStage,
  approveTestDesignCheckpoint,
  executeApiTestingStage,
  executeUiAutomationStage,
  executeDefectTriageStage,
  completeDefectReviewCheckpoint,
  executeReleaseIntelligenceStage,
  approveReleaseCheckpoint,
  terminateWorkflowRun,
} from './services/orchestrator.js';

const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4000',
  ...(process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()) : []),
];

const app = express();
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, true);
      }
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));

// Ensure artifacts directory exists and serve screenshots, traces, and HTML reports safely
fs.mkdirSync(config.artifactsDir, { recursive: true });
app.use('/api/artifacts', express.static(config.artifactsDir));

// Initialize DB on startup
getDb();

/**
 * Health check including live Target Application (Juice Shop) reachability & Gemini status.
 */
app.get('/api/health', async (_req, res) => {
  const settings = getSettingsMap();
  const targetUrl = settings.targetUrl || config.defaultTargetUrl;
  let targetReachable = false;
  let targetStatus = null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const resp = await fetch(`${targetUrl.replace(/\/$/, '')}/rest/admin/application-version`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    targetReachable = resp.ok;
    if (resp.ok) {
      targetStatus = await resp.json().catch(() => ({ ok: true }));
    }
  } catch {
    targetReachable = false;
  }

  res.json({
    ok: true,
    serverTime: new Date().toISOString(),
    sqlite: 'connected',
    aiProvider: getActiveAiProvider(),
    geminiConfigured: isGeminiConfigured(),
    geminiModel: settings.geminiModel || config.geminiModel,
    groqModel: settings.groqModel || 'llama-3.3-70b-versatile',
    targetUrl,
    targetReachable,
    targetStatus,
  });
});

/**
 * Overview Dashboard data aggregated strictly from SQLite execution records.
 */
app.get('/api/dashboard', (req, res) => {
  const db = getDb();
  const requestedRunId = req.query.runId;

  const runs = db
    .prepare('SELECT * FROM workflow_runs ORDER BY started_at DESC')
    .all();

  const activeRun = requestedRunId
    ? runs.find((r) => r.id === requestedRunId) || runs[0]
    : runs[0];

  if (!activeRun) {
    return res.json({
      hasData: false,
      activeRun: null,
      runs: [],
      metrics: {
        totalTests: 0,
        passedTests: 0,
        failedTests: 0,
        skippedTests: 0,
        passRate: 0,
        apiCount: 0,
        apiPassed: 0,
        uiCount: 0,
        uiPassed: 0,
      },
      defectSummary: {
        total: 0,
        critical: 0,
        high: 0,
        medium: 0,
        low: 0,
        open: 0,
        approved: 0,
        rejected: 0,
      },
      agentStates: {
        testDesign: 'Pending',
        apiTesting: 'Pending',
        uiAutomation: 'Pending',
        defectTriage: 'Pending',
        releaseIntelligence: 'Pending',
      },
      releaseDecision: null,
      riskRadar: [],
      trends: [],
      recentActivity: [],
      evidenceSamples: [],
    });
  }

  const executions = db
    .prepare('SELECT * FROM test_executions WHERE run_id = ?')
    .all(activeRun.id);

  const defects = db
    .prepare('SELECT * FROM defects WHERE run_id = ?')
    .all(activeRun.id);

  const apiExecs = executions.filter((e) => e.suite_type === 'api');
  const uiExecs = executions.filter((e) => e.suite_type === 'ui');

  const totalTests = executions.length;
  const passedTests = executions.filter((e) => e.status === 'passed').length;
  const failedTests = executions.filter((e) => e.status === 'failed').length;
  const skippedTests = executions.filter((e) => e.status === 'skipped').length;
  const passRate = totalTests > 0 ? Number(((passedTests / totalTests) * 100).toFixed(1)) : 0;

  const releaseDecisionRow = db
    .prepare('SELECT * FROM release_decisions WHERE run_id = ? ORDER BY id DESC LIMIT 1')
    .get(activeRun.id);

  const gate = evaluateDeterministicReleaseGate(activeRun.id);

  const recentActivity = db
    .prepare('SELECT * FROM agent_logs WHERE run_id = ? ORDER BY id DESC LIMIT 15')
    .all(activeRun.id);

  // Build execution trends across runs (up to last 10 runs, chronological)
  const trendRuns = [...runs].slice(0, 10).reverse();
  const trends = trendRuns.map((r) => {
    const rExecs = db.prepare('SELECT status, duration_ms FROM test_executions WHERE run_id = ?').all(r.id);
    const rPassed = rExecs.filter((e) => e.status === 'passed').length;
    const rFailed = rExecs.filter((e) => e.status === 'failed').length;
    const rTotal = rExecs.length;
    const rDecision = db
      .prepare('SELECT verdict, confidence_score FROM release_decisions WHERE run_id = ? ORDER BY id DESC LIMIT 1')
      .get(r.id);

    return {
      runId: r.id,
      releaseId: r.release_id,
      startedAt: r.started_at,
      total: rTotal,
      passed: rPassed,
      failed: rFailed,
      passRate: rTotal > 0 ? Number(((rPassed / rTotal) * 100).toFixed(1)) : 0,
      durationSec: Math.round((r.duration_ms || rExecs.reduce((s, x) => s + (x.duration_ms || 0), 0)) / 1000),
      verdict: rDecision?.verdict || 'Pending',
      confidenceScore: rDecision?.confidence_score ?? null,
    };
  });

  const evidenceSamples = executions
    .filter((e) => e.screenshot_path || e.response_payload)
    .slice(0, 4)
    .map((e) => ({
      id: e.id,
      suiteType: e.suite_type,
      testName: e.test_name,
      status: e.status,
      screenshotPath: e.screenshot_path,
      responsePayload: e.response_payload,
    }));

  res.json({
    hasData: true,
    activeRun: {
      ...activeRun,
      agent_states: JSON.parse(activeRun.agent_states || '{}'),
    },
    runs: runs.map((r) => {
      const rExecs = db.prepare('SELECT status FROM test_executions WHERE run_id = ?').all(r.id);
      const dec = db
        .prepare('SELECT verdict, confidence_score FROM release_decisions WHERE run_id = ? ORDER BY id DESC LIMIT 1')
        .get(r.id);
      return {
        ...r,
        totalTests: rExecs.length,
        passedTests: rExecs.filter((e) => e.status === 'passed').length,
        failedTests: rExecs.filter((e) => e.status === 'failed').length,
        verdict: dec?.verdict || 'Pending',
        confidenceScore: dec?.confidence_score ?? null,
      };
    }),
    metrics: {
      totalTests,
      passedTests,
      failedTests,
      skippedTests,
      passRate,
      apiCount: apiExecs.length,
      apiPassed: apiExecs.filter((e) => e.status === 'passed').length,
      uiCount: uiExecs.length,
      uiPassed: uiExecs.filter((e) => e.status === 'passed').length,
    },
    defectSummary: {
      total: defects.length,
      critical: defects.filter((d) => d.severity === 'Critical').length,
      high: defects.filter((d) => d.severity === 'High').length,
      medium: defects.filter((d) => d.severity === 'Medium').length,
      low: defects.filter((d) => d.severity === 'Low').length,
      open: defects.filter((d) => d.approval_status === 'Pending').length,
      approved: defects.filter((d) => d.approval_status === 'Approved').length,
      rejected: defects.filter((d) => d.approval_status === 'Rejected').length,
    },
    agentStates: JSON.parse(activeRun.agent_states || '{}'),
    releaseDecision: {
      ...(releaseDecisionRow || {}),
      verdict: gate.verdict,
      confidence_score: gate.confidenceScore,
      score_breakdown: gate.scoreBreakdown,
      blockers: gate.blockers,
      risk_radar: gate.riskRadar,
      reasoning:
        releaseDecisionRow?.reasoning ||
        'Preliminary deterministic evaluation (run Release Intelligence Agent for full synthesis).',
      human_status: releaseDecisionRow?.human_status || 'Pending',
    },
    riskRadar: gate.riskRadar,
    trends,
    recentActivity,
    evidenceSamples,
  });
});

/**
 * Workflows CRUD & Stage Execution
 */
app.get('/api/workflows', (_req, res) => {
  const db = getDb();
  const runs = db.prepare('SELECT * FROM workflow_runs ORDER BY started_at DESC').all();
  const enriched = runs.map((r) => {
    const execs = db.prepare('SELECT status FROM test_executions WHERE run_id = ?').all(r.id);
    const defs = db.prepare('SELECT id FROM defects WHERE run_id = ?').all(r.id);
    const dec = db
      .prepare('SELECT verdict, confidence_score, human_status FROM release_decisions WHERE run_id = ? ORDER BY id DESC LIMIT 1')
      .get(r.id);
    return {
      ...r,
      agent_states: JSON.parse(r.agent_states || '{}'),
      totalTests: execs.length,
      passedTests: execs.filter((e) => e.status === 'passed').length,
      failedTests: execs.filter((e) => e.status === 'failed').length,
      skippedTests: execs.filter((e) => e.status === 'skipped').length,
      defectCount: defs.length,
      verdict: dec?.verdict || 'Pending',
      confidenceScore: dec?.confidence_score ?? null,
      humanStatus: dec?.human_status || 'Pending',
    };
  });
  res.json(enriched);
});

app.post('/api/workflows', (req, res) => {
  try {
    const { requirement, releaseId, targetUrl, environment } = req.body;
    if (!requirement || !requirement.trim()) {
      return res.status(400).json({ error: 'Requirement text is required.' });
    }
    const run = createWorkflowRun({ requirement: requirement.trim(), releaseId, targetUrl, environment });
    res.status(201).json({
      ...run,
      agent_states: JSON.parse(run.agent_states || '{}'),
    });
  } catch (err) {
    res.status(409).json({ error: err.message });
  }
});

app.get('/api/workflows/:id', (req, res) => {
  const db = getDb();
  const run = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(req.params.id);
  if (!run) {
    return res.status(404).json({ error: 'Workflow run not found.' });
  }

  const logs = db
    .prepare('SELECT * FROM agent_logs WHERE run_id = ? ORDER BY id ASC')
    .all(run.id);
  const testCases = db
    .prepare('SELECT * FROM test_cases WHERE run_id = ? ORDER BY code ASC')
    .all(run.id);
  const executions = db
    .prepare('SELECT * FROM test_executions WHERE run_id = ? ORDER BY id ASC')
    .all(run.id);
  const defects = db
    .prepare('SELECT * FROM defects WHERE run_id = ? ORDER BY created_at DESC')
    .all(run.id);
  const approvals = db
    .prepare('SELECT * FROM approvals WHERE run_id = ? ORDER BY id ASC')
    .all(run.id);
  const releaseDecision = db
    .prepare('SELECT * FROM release_decisions WHERE run_id = ? ORDER BY id DESC LIMIT 1')
    .get(run.id);
  const aiEvaluations = db
    .prepare('SELECT * FROM ai_evaluations WHERE run_id = ? ORDER BY id ASC')
    .all(run.id);
  const bugTickets = db
    .prepare('SELECT * FROM bug_tickets WHERE run_id = ? ORDER BY created_at DESC')
    .all(run.id);

  let liveUiTests = [];
  let liveApiTests = [];
  const parsedStates = JSON.parse(run.agent_states || '{}');
  if (parsedStates.uiAutomation === 'Running') {
    const liveFile = path.join(config.artifactsDir, 'runs', run.id, 'ui', 'ui-live-status.json');
    if (fs.existsSync(liveFile)) {
      try {
        liveUiTests = JSON.parse(fs.readFileSync(liveFile, 'utf-8'));
      } catch {
        liveUiTests = [];
      }
    }
  }
  if (parsedStates.apiTesting === 'Running') {
    const liveApiFile = path.join(config.artifactsDir, 'runs', run.id, 'api', 'api-live-status.json');
    if (fs.existsSync(liveApiFile)) {
      try {
        liveApiTests = JSON.parse(fs.readFileSync(liveApiFile, 'utf-8'));
      } catch {
        liveApiTests = [];
      }
    }
  }

  res.json({
    run: {
      ...run,
      agent_states: parsedStates,
    },
    logs,
    testCases,
    executions,
    liveUiTests,
    liveApiTests,
    defects,
    bugTickets,
    approvals,
    releaseDecision: releaseDecision
      ? {
          ...releaseDecision,
          score_breakdown: JSON.parse(releaseDecision.score_breakdown || '[]'),
          blockers: JSON.parse(releaseDecision.blockers || '[]'),
          risk_radar: JSON.parse(releaseDecision.risk_radar || '[]'),
        }
      : null,
    aiEvaluations,
  });
});

app.post('/api/workflows/:id/design', async (req, res) => {
  try {
    const allowBaseline = Boolean(req.body?.allowDeterministicBaseline);
    const result = await executeTestDesignStage(req.params.id, allowBaseline);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/workflows/:id/approve-design', (req, res) => {
  try {
    const { decision, reviewerName, comments } = req.body;
    if (!['Approved', 'Rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be Approved or Rejected.' });
    }
    const updated = approveTestDesignCheckpoint(req.params.id, { decision, reviewerName, comments });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/workflows/:id/run-api', async (req, res) => {
  try {
    const result = await executeApiTestingStage(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/workflows/:id/run-ui', async (req, res) => {
  try {
    const result = await executeUiAutomationStage(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/workflows/:id/triage', async (req, res) => {
  try {
    const result = await executeDefectTriageStage(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/workflows/:id/complete-triage', (req, res) => {
  try {
    const updated = completeDefectReviewCheckpoint(req.params.id, req.body || {});
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/workflows/:id/evaluate-release', async (req, res) => {
  try {
    const result = await executeReleaseIntelligenceStage(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/workflows/:id/approve-release', (req, res) => {
  try {
    const { decision, reviewerName, comments } = req.body;
    if (!['GO', 'NO-GO', 'GO WITH RISKS', 'Rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Invalid release decision.' });
    }
    const updated = approveReleaseCheckpoint(req.params.id, { decision, reviewerName, comments });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/workflows/:id/terminate', (req, res) => {
  try {
    const updated = terminateWorkflowRun(req.params.id, req.body?.reason);
    res.json({
      ...updated,
      agent_states: JSON.parse(updated.agent_states || '{}'),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Test Cases CRUD (Test Design Studio)
 */
app.put('/api/test-cases/:id', (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM test_cases WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Test case not found.' });

  const {
    scenario,
    description,
    preconditions,
    steps,
    expected_result,
    test_type,
    priority,
    automation_feasibility,
    approval_status,
  } = req.body;

  db.prepare(`
    UPDATE test_cases
    SET scenario = COALESCE(?, scenario),
        description = COALESCE(?, description),
        preconditions = COALESCE(?, preconditions),
        steps = COALESCE(?, steps),
        expected_result = COALESCE(?, expected_result),
        test_type = COALESCE(?, test_type),
        priority = COALESCE(?, priority),
        automation_feasibility = COALESCE(?, automation_feasibility),
        approval_status = COALESCE(?, approval_status),
        edited_by_human = 1
    WHERE id = ?
  `).run(
    scenario ?? null,
    description ?? null,
    preconditions ?? null,
    steps ? (Array.isArray(steps) ? JSON.stringify(steps) : steps) : null,
    expected_result ?? null,
    test_type ?? null,
    priority ?? null,
    automation_feasibility ?? null,
    approval_status ?? null,
    req.params.id
  );

  res.json(db.prepare('SELECT * FROM test_cases WHERE id = ?').get(req.params.id));
});

app.delete('/api/test-cases/:id', (req, res) => {
  const db = getDb();
  const info = db.prepare('DELETE FROM test_cases WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Test case not found.' });
  res.json({ deleted: true });
});

/**
 * Defects Review / Reclassification (Checkpoint 2)
 */
app.put('/api/defects/:id', (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM defects WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Defect not found.' });

  const { approval_status, reclassified_to, severity, priority, reviewer_notes } = req.body;

  db.prepare(`
    UPDATE defects
    SET approval_status = COALESCE(?, approval_status),
        reclassified_to = COALESCE(?, reclassified_to),
        severity = COALESCE(?, severity),
        priority = COALESCE(?, priority),
        reviewer_notes = COALESCE(?, reviewer_notes)
    WHERE id = ?
  `).run(
    approval_status ?? null,
    reclassified_to ?? null,
    severity ?? null,
    priority ?? null,
    reviewer_notes ?? null,
    req.params.id
  );

  res.json(db.prepare('SELECT * FROM defects WHERE id = ?').get(req.params.id));
});

/**
 * Internal Demo Bug Tracker (Jira-ready ticket preview & QA Lead approval before sending to Dev)
 */
app.get('/api/bugs', (req, res) => {
  const db = getDb();
  const { runId } = req.query;
  const rows = runId
    ? db.prepare('SELECT * FROM bug_tickets WHERE run_id = ? ORDER BY created_at DESC').all(runId)
    : db.prepare('SELECT * FROM bug_tickets ORDER BY created_at DESC').all();
  res.json(rows);
});

app.post('/api/defects/:id/log-bug', (req, res) => {
  const db = getDb();
  const defect = db.prepare('SELECT * FROM defects WHERE id = ?').get(req.params.id);
  if (!defect) return res.status(404).json({ error: 'Defect not found.' });

  const existing = db.prepare('SELECT * FROM bug_tickets WHERE defect_id = ?').get(defect.id);
  if (existing) return res.json(existing);

  const count = db.prepare('SELECT COUNT(*) as c FROM bug_tickets').get().c;
  const bugId = `BUG-${101 + count}`;
  const now = new Date().toISOString();
  const classification = defect.reclassified_to || defect.classification;
  const defaultTeam =
    classification === 'Test Automation Issue'
      ? 'QA Automation Team'
      : classification === 'Environment Issue'
      ? 'DevOps / Infra Team'
      : 'Frontend & Checkout Dev Team';

  const assignedTeam = req.body?.assignedTeam || defaultTeam;

  db.prepare(`
    INSERT INTO bug_tickets (
      id, defect_id, run_id, title, description, reproduction_steps,
      expected_result, actual_result, severity, priority, classification,
      evidence_ref, assigned_team, ticket_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Awaiting QA Lead Approval', ?)
  `).run(
    bugId,
    defect.id,
    defect.run_id,
    defect.title,
    defect.description,
    defect.reproduction_steps,
    defect.expected_result,
    defect.actual_result,
    defect.severity,
    defect.priority,
    classification,
    defect.evidence_ref,
    assignedTeam,
    now
  );

  db.prepare(`
    INSERT INTO agent_logs (run_id, agent_name, status, message, created_at)
    VALUES (?, 'Bug Tracker', 'Awaiting Human Approval', ?, ?)
  `).run(
    defect.run_id,
    `Created internal bug ticket ${bugId} for ${defect.id}. Awaiting QA Lead approval before sending to ${assignedTeam}.`,
    now
  );

  res.status(201).json(db.prepare('SELECT * FROM bug_tickets WHERE id = ?').get(bugId));
});

app.post('/api/bugs/:id/approve-send', (req, res) => {
  const db = getDb();
  const bug = db.prepare('SELECT * FROM bug_tickets WHERE id = ?').get(req.params.id);
  if (!bug) return res.status(404).json({ error: 'Bug ticket not found.' });

  const { decision = 'Approved & Sent to Developer', assignedTeam, notes = '', reviewerName = 'QA Lead' } = req.body || {};
  const now = new Date().toISOString();
  const sentAt = decision === 'Approved & Sent to Developer' ? now : null;

  db.prepare(`
    UPDATE bug_tickets
    SET ticket_status = ?,
        assigned_team = COALESCE(?, assigned_team),
        qa_approved_by = ?,
        qa_approval_notes = ?,
        sent_to_dev_at = COALESCE(?, sent_to_dev_at)
    WHERE id = ?
  `).run(decision, assignedTeam ?? null, reviewerName, notes, sentAt, bug.id);

  db.prepare(`
    INSERT INTO agent_logs (run_id, agent_name, status, message, created_at)
    VALUES (?, 'QA Lead (Bug Approval)', 'Completed', ?, ?)
  `).run(
    bug.run_id,
    `${bug.id} marked "${decision}" by ${reviewerName}${assignedTeam ? ` → ${assignedTeam}` : ''}.`,
    now
  );

  res.json(db.prepare('SELECT * FROM bug_tickets WHERE id = ?').get(bug.id));
});

/**
 * Compare two actual execution runs
 */
app.get('/api/runs/compare', (req, res) => {
  const { runA, runB } = req.query;
  if (!runA || !runB) {
    return res.status(400).json({ error: 'Both runA and runB query params are required.' });
  }

  const db = getDb();
  const summarize = (id) => {
    const run = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(id);
    if (!run) return null;
    const execs = db.prepare('SELECT * FROM test_executions WHERE run_id = ?').all(id);
    const defs = db.prepare('SELECT * FROM defects WHERE run_id = ?').all(id);
    const dec = db
      .prepare('SELECT verdict, confidence_score FROM release_decisions WHERE run_id = ? ORDER BY id DESC LIMIT 1')
      .get(id);
    const passed = execs.filter((e) => e.status === 'passed').length;
    const failed = execs.filter((e) => e.status === 'failed').length;
    const skipped = execs.filter((e) => e.status === 'skipped').length;
    return {
      run,
      totalTests: execs.length,
      passed,
      failed,
      skipped,
      passRate: execs.length > 0 ? Number(((passed / execs.length) * 100).toFixed(1)) : 0,
      defectCount: defs.length,
      verdict: dec?.verdict || 'Pending',
      confidenceScore: dec?.confidence_score ?? null,
      executions: execs,
    };
  };

  const summaryA = summarize(runA);
  const summaryB = summarize(runB);
  if (!summaryA || !summaryB) {
    return res.status(404).json({ error: 'One or both selected runs were not found.' });
  }

  res.json({
    runA: summaryA,
    runB: summaryB,
    deltas: {
      passRateDelta: Number((summaryB.passRate - summaryA.passRate).toFixed(1)),
      passedDelta: summaryB.passed - summaryA.passed,
      failedDelta: summaryB.failed - summaryA.failed,
      defectDelta: summaryB.defectCount - summaryA.defectCount,
    },
  });
});

/**
 * Analytics endpoint across all historical runs
 */
app.get('/api/analytics', (_req, res) => {
  const db = getDb();
  const runs = db.prepare('SELECT * FROM workflow_runs ORDER BY started_at ASC').all();
  const allExecs = db.prepare('SELECT * FROM test_executions').all();
  const allDefects = db.prepare('SELECT * FROM defects').all();
  const allEvals = db.prepare('SELECT * FROM ai_evaluations').all();

  const runHistory = runs.map((r) => {
    const execs = allExecs.filter((e) => e.run_id === r.id);
    const defs = allDefects.filter((d) => d.run_id === r.id);
    const apiExecs = execs.filter((e) => e.suite_type === 'api');
    const avgApiMs =
      apiExecs.length > 0
        ? Math.round(apiExecs.reduce((s, x) => s + (x.duration_ms || 0), 0) / apiExecs.length)
        : 0;
    const passed = execs.filter((e) => e.status === 'passed').length;
    return {
      releaseId: r.release_id,
      runId: r.id,
      passRate: execs.length > 0 ? Number(((passed / execs.length) * 100).toFixed(1)) : 0,
      totalTests: execs.length,
      defects: defs.length,
      avgApiMs,
      durationSec: Math.round((r.duration_ms || execs.reduce((s, x) => s + (x.duration_ms || 0), 0)) / 1000),
    };
  });

  // Stability per test name
  const testMap = new Map();
  for (const e of allExecs) {
    const entry = testMap.get(e.test_name) || { testName: e.test_name, suiteType: e.suite_type, runs: 0, passes: 0, fails: 0 };
    entry.runs += 1;
    if (e.status === 'passed') entry.passes += 1;
    if (e.status === 'failed') entry.fails += 1;
    testMap.set(e.test_name, entry);
  }
  const stability = Array.from(testMap.values())
    .map((t) => ({
      ...t,
      stabilityPct: t.runs > 0 ? Number(((t.passes / t.runs) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => a.stabilityPct - b.stabilityPct);

  res.json({
    runHistory,
    stability,
    aiEvaluations: allEvals,
  });
});

/**
 * Settings API (never returns GEMINI_API_KEY value, only configured boolean)
 */
app.get('/api/settings', (_req, res) => {
  const settings = getSettingsMap();
  res.json({
    ...settings,
    aiProvider: getActiveAiProvider(),
    geminiConfigured: isGeminiConfigured(),
  });
});

app.put('/api/settings', (req, res) => {
  const { geminiApiKey, groqApiKey, ...rest } = req.body || {};
  if (typeof geminiApiKey === 'string' && geminiApiKey.trim().length > 0) {
    process.env.GEMINI_API_KEY = geminiApiKey.trim();
  }
  if (typeof groqApiKey === 'string' && groqApiKey.trim().length > 0) {
    process.env.GROQ_API_KEY = groqApiKey.trim();
  }
  updateSettingsMap(rest);
  res.json({
    ...getSettingsMap(),
    aiProvider: getActiveAiProvider(),
    geminiConfigured: isGeminiConfigured(),
  });
});

/**
 * Downloadable Reports
 */
app.get('/api/reports/:runId/:type', async (req, res) => {
  try {
    const format =
      req.query.format === 'json'
        ? 'json'
        : req.query.format === 'pdf'
        ? 'pdf'
        : 'html';
    const report = await buildReport(req.params.runId, req.params.type, format);
    res.setHeader('Content-Type', report.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${report.filename}"`);
    res.send(report.content);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

/**
 * Optional production static hosting (used on Render when SERVE_STATIC=true).
 * Disabled locally so http://localhost:4000 stays strictly API-only.
 */
if (process.env.SERVE_STATIC === 'true') {
  const clientDist = path.join(config.rootDir, 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }
}

/**
 * Backend API Root Information
 */
app.get('/', (_req, res) => {
  res.json({
    service: 'Agentic QA Command Center Backend API',
    status: 'running',
    version: '1.0.0',
    apiBase: '/api',
    healthEndpoint: '/api/health',
    frontendUrl: 'http://localhost:5173',
  });
});

app.listen(config.port, () => {
  console.log(`Agentic QA Command Center backend listening on http://localhost:${config.port}`);
});
