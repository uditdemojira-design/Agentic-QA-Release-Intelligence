import { v4 as uuidv4 } from 'uuid';
import { getDb, getSettingsMap } from '../db/database.js';
import { runTestDesignAgent } from '../agents/testDesignAgent.js';
import { runApiTestingAgent } from '../agents/apiTestingAgent.js';
import { runUiAutomationAgent } from '../agents/uiAutomationAgent.js';
import { runDefectTriageAgent } from '../agents/defectTriageAgent.js';
import { runReleaseIntelligenceAgent } from '../agents/releaseIntelligenceAgent.js';
import {
  markRunTerminated,
  isRunTerminated,
  clearRunTerminated,
} from './processRegistry.js';

// In-memory lock to prevent duplicate concurrent execution on the same run or stage
const activeRunLocks = new Set();

const DEFAULT_AGENT_STATES = {
  testDesign: 'Pending',
  apiTesting: 'Pending',
  uiAutomation: 'Pending',
  defectTriage: 'Pending',
  releaseIntelligence: 'Pending',
};

/**
 * Logs an agent event to SQLite.
 */
export function logAgentEvent(runId, agentName, status, message, details = null) {
  const db = getDb();
  db.prepare(`
    INSERT INTO agent_logs (run_id, agent_name, status, message, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    runId,
    agentName,
    status,
    message,
    details ? JSON.stringify(details) : null,
    new Date().toISOString()
  );
}

/**
 * Updates agent_states JSON and current_stage for a run.
 */
function updateRunState(runId, patch) {
  const db = getDb();
  const run = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
  if (!run) return null;

  const states = JSON.parse(run.agent_states || '{}');
  const nextStates = patch.agentStates ? { ...states, ...patch.agentStates } : states;

  db.prepare(`
    UPDATE workflow_runs
    SET status = COALESCE(?, status),
        current_stage = COALESCE(?, current_stage),
        agent_states = ?,
        completed_at = COALESCE(?, completed_at),
        duration_ms = COALESCE(?, duration_ms),
        ai_used = COALESCE(?, ai_used)
    WHERE id = ?
  `).run(
    patch.status ?? null,
    patch.currentStage ?? null,
    JSON.stringify(nextStates),
    patch.completedAt ?? null,
    patch.durationMs ?? null,
    patch.aiUsed !== undefined ? (patch.aiUsed ? 1 : 0) : null,
    runId
  );

  return db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
}

/**
 * Creates a new workflow run. Prevents duplicate concurrent active runs if requested.
 */
export function createWorkflowRun({ requirement, releaseId, targetUrl, environment }) {
  const db = getDb();
  const settings = getSettingsMap();

  const runningRun = db
    .prepare("SELECT id FROM workflow_runs WHERE status = 'Running'")
    .get();
  if (runningRun) {
    throw new Error(`Workflow run ${runningRun.id} is currently running. Wait for it to finish before starting another.`);
  }

  const count = db.prepare('SELECT COUNT(*) as c FROM workflow_runs').get().c;
  const id = `run-${Date.now()}-${uuidv4().slice(0, 6)}`;
  const resolvedReleaseId = releaseId || `REL-1.${count + 1}.0`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO workflow_runs (
      id, release_id, requirement, target_url, environment,
      status, current_stage, agent_states, started_at
    ) VALUES (?, ?, ?, ?, ?, 'Pending', 'test_design', ?, ?)
  `).run(
    id,
    resolvedReleaseId,
    requirement,
    targetUrl || settings.targetUrl || 'http://localhost:3000',
    environment || settings.environment || 'local-docker',
    JSON.stringify(DEFAULT_AGENT_STATES),
    now
  );

  logAgentEvent(id, 'Orchestrator', 'Pending', `Workflow ${resolvedReleaseId} initialized.`);
  return db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(id);
}

/**
 * Step 1: Execute Test Design Agent and pause at Checkpoint 1.
 */
export async function executeTestDesignStage(runId, allowDeterministicBaseline = false) {
  if (activeRunLocks.has(runId)) {
    throw new Error(`Run ${runId} already has an active stage executing.`);
  }
  activeRunLocks.add(runId);

  const db = getDb();
  const run = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
  if (!run) {
    activeRunLocks.delete(runId);
    throw new Error(`Workflow run ${runId} not found.`);
  }

  try {
    updateRunState(runId, {
      status: 'Running',
      currentStage: 'test_design',
      agentStates: { testDesign: 'Running' },
    });
    logAgentEvent(runId, 'Test Design Agent', 'Running', 'Analyzing requirement and generating test suite...');

    // Clear existing pending cases if re-running design
    db.prepare('DELETE FROM test_cases WHERE run_id = ?').run(runId);

    const result = await runTestDesignAgent({
      runId,
      requirement: run.requirement,
      targetUrl: run.target_url,
      allowDeterministicBaseline,
    });

    if (result.testCasesCount === 0) {
      updateRunState(runId, {
        status: 'Failed',
        agentStates: { testDesign: 'Failed' },
      });
      logAgentEvent(runId, 'Test Design Agent', 'Failed', result.error || 'AI unavailable and baseline not enabled.');
      return { ok: false, ...result };
    }

    updateRunState(runId, {
      status: 'Awaiting Human Approval',
      currentStage: 'checkpoint_1_design',
      agentStates: { testDesign: 'Awaiting Human Approval' },
      aiUsed: result.aiUsed,
    });
    logAgentEvent(
      runId,
      'Test Design Agent',
      'Awaiting Human Approval',
      `Generated ${result.testCasesCount} test cases (${result.source}). Awaiting QA Lead approval (Checkpoint 1).`,
      result.analysis
    );

    return { ok: true, ...result };
  } catch (err) {
    updateRunState(runId, {
      status: 'Failed',
      agentStates: { testDesign: 'Failed' },
    });
    logAgentEvent(runId, 'Test Design Agent', 'Failed', err.message);
    throw err;
  } finally {
    activeRunLocks.delete(runId);
  }
}

/**
 * Checkpoint 1: QA Lead approves or rejects the generated test suite.
 */
export function approveTestDesignCheckpoint(runId, { decision, reviewerName = 'QA Lead', comments = '' }) {
  const db = getDb();
  const run = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
  if (!run) throw new Error(`Workflow run ${runId} not found.`);

  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO approvals (run_id, checkpoint, ai_recommendation, human_decision, reviewer_name, comments, created_at)
    VALUES (?, 'Checkpoint 1: Test Design', 'Approve generated test suite', ?, ?, ?, ?)
  `).run(runId, decision, reviewerName, comments, now);

  if (decision === 'Approved') {
    db.prepare("UPDATE test_cases SET approval_status = 'Approved' WHERE run_id = ? AND approval_status = 'Pending'").run(runId);
    updateRunState(runId, {
      status: 'Pending',
      currentStage: 'api_testing',
      agentStates: { testDesign: 'Completed' },
    });
    logAgentEvent(runId, 'QA Lead (Checkpoint 1)', 'Completed', `Test suite approved by ${reviewerName}. Ready for API & UI execution.`);
  } else {
    db.prepare("UPDATE test_cases SET approval_status = 'Rejected' WHERE run_id = ? AND approval_status = 'Pending'").run(runId);
    updateRunState(runId, {
      status: 'Failed',
      agentStates: { testDesign: 'Failed' },
    });
    logAgentEvent(runId, 'QA Lead (Checkpoint 1)', 'Failed', `Test suite rejected by ${reviewerName}: ${comments}`);
  }

  return db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
}

/**
 * Step 2: Execute API Testing Agent (Playwright APIRequestContext).
 */
export async function executeApiTestingStage(runId) {
  if (activeRunLocks.has(runId)) {
    throw new Error(`Run ${runId} already has an active stage executing.`);
  }
  activeRunLocks.add(runId);

  const db = getDb();
  const run = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
  if (!run) {
    activeRunLocks.delete(runId);
    throw new Error(`Workflow run ${runId} not found.`);
  }

  const settings = getSettingsMap();
  const effectiveTargetUrl =
    run.target_url?.includes('localhost:3000') &&
    settings.targetUrl &&
    !settings.targetUrl.includes('localhost:3000')
      ? settings.targetUrl
      : run.target_url;

  try {
    clearRunTerminated(runId);
    updateRunState(runId, {
      status: 'Running',
      currentStage: 'api_testing',
      agentStates: { apiTesting: 'Running' },
    });
    logAgentEvent(runId, 'API Testing Agent', 'Running', `Executing Playwright API suite against ${effectiveTargetUrl}...`);

    const result = await runApiTestingAgent({
      runId,
      targetUrl: effectiveTargetUrl,
    });

    if (isRunTerminated(runId)) {
      return { ...result, terminated: true };
    }

    const status = result.total > 0 ? 'Completed' : 'Failed';
    updateRunState(runId, {
      status: 'Pending',
      currentStage: 'ui_automation',
      agentStates: {
        apiTesting: status,
        defectTriage: 'Pending',
        releaseIntelligence: 'Pending',
      },
    });
    logAgentEvent(
      runId,
      'API Testing Agent',
      status,
      `API execution finished: ${result.passed}/${result.total} passed, ${result.failed} failed.`
    );

    return result;
  } catch (err) {
    updateRunState(runId, {
      status: 'Failed',
      agentStates: { apiTesting: 'Failed' },
    });
    logAgentEvent(runId, 'API Testing Agent', 'Failed', err.message);
    throw err;
  } finally {
    activeRunLocks.delete(runId);
  }
}

/**
 * Step 3: Execute UI Automation Agent (Playwright E2E Browser).
 */
export async function executeUiAutomationStage(runId) {
  if (activeRunLocks.has(runId)) {
    throw new Error(`Run ${runId} already has an active stage executing.`);
  }
  activeRunLocks.add(runId);

  const db = getDb();
  const run = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
  if (!run) {
    activeRunLocks.delete(runId);
    throw new Error(`Workflow run ${runId} not found.`);
  }

  const settings = getSettingsMap();
  const effectiveTargetUrl =
    run.target_url?.includes('localhost:3000') &&
    settings.targetUrl &&
    !settings.targetUrl.includes('localhost:3000')
      ? settings.targetUrl
      : run.target_url;

  try {
    clearRunTerminated(runId);
    updateRunState(runId, {
      status: 'Running',
      currentStage: 'ui_automation',
      agentStates: { uiAutomation: 'Running' },
    });
    logAgentEvent(runId, 'UI Automation Agent', 'Running', `Executing Playwright E2E UI suite against ${effectiveTargetUrl}...`);

    const result = await runUiAutomationAgent({
      runId,
      targetUrl: effectiveTargetUrl,
    });

    if (isRunTerminated(runId)) {
      return { ...result, terminated: true };
    }

    const status = result.total > 0 ? 'Completed' : 'Failed';
    updateRunState(runId, {
      status: 'Pending',
      currentStage: 'defect_triage',
      agentStates: {
        uiAutomation: status,
        defectTriage: 'Pending',
        releaseIntelligence: 'Pending',
      },
    });
    logAgentEvent(
      runId,
      'UI Automation Agent',
      status,
      `UI E2E execution finished: ${result.passed}/${result.total} passed, ${result.failed} failed.`
    );

    return result;
  } catch (err) {
    updateRunState(runId, {
      status: 'Failed',
      agentStates: { uiAutomation: 'Failed' },
    });
    logAgentEvent(runId, 'UI Automation Agent', 'Failed', err.message);
    throw err;
  } finally {
    activeRunLocks.delete(runId);
  }
}

/**
 * Step 4: Execute Defect Triage Agent and pause at Checkpoint 2 if defects exist.
 */
export async function executeDefectTriageStage(runId) {
  if (activeRunLocks.has(runId)) {
    throw new Error(`Run ${runId} already has an active stage executing.`);
  }
  activeRunLocks.add(runId);

  try {
    updateRunState(runId, {
      status: 'Running',
      currentStage: 'defect_triage',
      agentStates: { defectTriage: 'Running' },
    });
    logAgentEvent(runId, 'Defect Triage Agent', 'Running', 'Analyzing failed API & UI executions...');

    const result = await runDefectTriageAgent({ runId });
    const nextAgentState = result.defectsCreated > 0 ? 'Awaiting Human Approval' : 'Completed';
    const nextRunStatus = result.defectsCreated > 0 ? 'Awaiting Human Approval' : 'Pending';

    updateRunState(runId, {
      status: nextRunStatus,
      currentStage: result.defectsCreated > 0 ? 'checkpoint_2_triage' : 'release_intelligence',
      agentStates: { defectTriage: nextAgentState },
    });

    logAgentEvent(
      runId,
      'Defect Triage Agent',
      nextAgentState,
      result.defectsCreated > 0
        ? `Triaged ${result.defectsCreated} defect(s). Awaiting QA Lead review (Checkpoint 2).`
        : 'Zero failures detected. No defects created.'
    );

    return result;
  } catch (err) {
    updateRunState(runId, {
      status: 'Failed',
      agentStates: { defectTriage: 'Failed' },
    });
    logAgentEvent(runId, 'Defect Triage Agent', 'Failed', err.message);
    throw err;
  } finally {
    activeRunLocks.delete(runId);
  }
}

/**
 * Checkpoint 2: Confirm all defects reviewed and unlock Release Intelligence.
 */
export function completeDefectReviewCheckpoint(runId, { reviewerName = 'QA Lead', comments = '' }) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO approvals (run_id, checkpoint, ai_recommendation, human_decision, reviewer_name, comments, created_at)
    VALUES (?, 'Checkpoint 2: Defect Triage', 'Review triaged defects', 'Approved', ?, ?, ?)
  `).run(runId, reviewerName, comments || 'Defect classifications reviewed by QA Lead', now);

  updateRunState(runId, {
    status: 'Pending',
    currentStage: 'release_intelligence',
    agentStates: { defectTriage: 'Completed' },
  });
  logAgentEvent(runId, 'QA Lead (Checkpoint 2)', 'Completed', `Defect review completed by ${reviewerName}.`);
  return db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
}

/**
 * Step 5: Execute Release Intelligence Agent and pause at Checkpoint 3.
 */
export async function executeReleaseIntelligenceStage(runId) {
  if (activeRunLocks.has(runId)) {
    throw new Error(`Run ${runId} already has an active stage executing.`);
  }
  activeRunLocks.add(runId);

  try {
    updateRunState(runId, {
      status: 'Running',
      currentStage: 'release_intelligence',
      agentStates: { releaseIntelligence: 'Running' },
    });
    logAgentEvent(runId, 'Release Intelligence Agent', 'Running', 'Evaluating release gates, risk radar, and confidence score...');

    const result = await runReleaseIntelligenceAgent({ runId });
    updateRunState(runId, {
      status: 'Awaiting Human Approval',
      currentStage: 'checkpoint_3_release',
      agentStates: { releaseIntelligence: 'Awaiting Human Approval' },
    });
    logAgentEvent(
      runId,
      'Release Intelligence Agent',
      'Awaiting Human Approval',
      `Recommended ${result.verdict} (${result.confidenceScore}% confidence). Awaiting final QA Lead decision (Checkpoint 3).`
    );

    return result;
  } catch (err) {
    updateRunState(runId, {
      status: 'Failed',
      agentStates: { releaseIntelligence: 'Failed' },
    });
    logAgentEvent(runId, 'Release Intelligence Agent', 'Failed', err.message);
    throw err;
  } finally {
    activeRunLocks.delete(runId);
  }
}

/**
 * Checkpoint 3: Final human release decision (never auto-publishes).
 */
export function approveReleaseCheckpoint(runId, { decision, reviewerName = 'QA Lead', comments = '' }) {
  const db = getDb();
  const run = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
  if (!run) throw new Error(`Workflow run ${runId} not found.`);

  const releaseDecision = db
    .prepare('SELECT * FROM release_decisions WHERE run_id = ? ORDER BY id DESC LIMIT 1')
    .get(runId);

  const now = new Date().toISOString();
  const durationMs = Math.max(0, new Date(now).getTime() - new Date(run.started_at).getTime());

  db.prepare(`
    INSERT INTO approvals (run_id, checkpoint, ai_recommendation, human_decision, reviewer_name, comments, created_at)
    VALUES (?, 'Checkpoint 3: Release Decision', ?, ?, ?, ?, ?)
  `).run(
    runId,
    releaseDecision ? `${releaseDecision.verdict} (${releaseDecision.confidence_score}%)` : 'N/A',
    decision,
    reviewerName,
    comments,
    now
  );

  db.prepare(`
    UPDATE release_decisions
    SET human_status = ?
    WHERE run_id = ?
  `).run(decision, runId);

  updateRunState(runId, {
    status: 'Completed',
    currentStage: 'completed',
    agentStates: { releaseIntelligence: 'Completed' },
    completedAt: now,
    durationMs,
  });

  logAgentEvent(
    runId,
    'QA Lead (Checkpoint 3)',
    'Completed',
    `Final release decision recorded by ${reviewerName}: ${decision}.`
  );

  return db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
}

/**
 * Terminates an active workflow execution, kills any running Playwright process,
 * releases the stage lock, and marks running stages as Failed/Terminated.
 */
export function terminateWorkflowRun(runId, reason = 'Terminated by QA Lead') {
  const db = getDb();
  const run = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
  if (!run) throw new Error(`Workflow run ${runId} not found.`);

  const killedProcess = markRunTerminated(runId);
  activeRunLocks.delete(runId);

  const states = JSON.parse(run.agent_states || '{}');
  const nextStates = { ...states };
  for (const [k, v] of Object.entries(nextStates)) {
    if (v === 'Running') {
      nextStates[k] = 'Failed';
    }
  }

  const now = new Date().toISOString();
  const durationMs = Math.max(0, new Date(now).getTime() - new Date(run.started_at).getTime());

  const updated = updateRunState(runId, {
    status: 'Failed',
    agentStates: nextStates,
    completedAt: now,
    durationMs,
  });

  logAgentEvent(
    runId,
    'Orchestrator',
    'Failed',
    `${reason}${killedProcess ? ' (active test process terminated)' : ''}.`
  );

  return updated;
}
