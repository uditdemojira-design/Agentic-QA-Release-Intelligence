import { callGeminiStructured } from '../services/geminiClient.js';
import { getDb } from '../db/database.js';

const SYSTEM_INSTRUCTION = `You are a Staff QA Lead & Defect Triage Agent.
Analyze actual failed API and UI test executions and classify each failure accurately into ONE of:
- "Product Bug"
- "Test Automation Issue"
- "Environment Issue"
- "Test Data Issue"

Do NOT classify every failure as a Product Bug. Look carefully at connection errors (ECONNREFUSED -> Environment Issue), locator/timeout issues (Test Automation Issue), duplicate/missing seed data (Test Data Issue), and genuine HTTP 500 or functional contract violations (Product Bug).
Return strictly valid JSON.`;

/**
 * Agent 4: Defect Triage Agent
 * Analyzes all failed tests in a run and creates structured defect records.
 *
 * @param {Object} params
 * @param {string} params.runId
 */
export async function runDefectTriageAgent({ runId }) {
  const db = getDb();
  const now = new Date().toISOString();

  const failedExecutions = db
    .prepare("SELECT * FROM test_executions WHERE run_id = ? AND status = 'failed'")
    .all(runId);

  // Clear any prior pending defects for this run before re-triaging
  db.prepare('DELETE FROM defects WHERE run_id = ?').run(runId);

  if (failedExecutions.length === 0) {
    return {
      aiUsed: false,
      defectsCreated: 0,
      message: 'Zero failed tests in this run. No defects to triage.',
    };
  }

  const failureSummaries = failedExecutions.map((f) => ({
    executionId: f.id,
    suiteType: f.suite_type,
    testName: f.test_name,
    endpoint: f.endpoint,
    method: f.method,
    statusCode: f.status_code,
    expectedResult: f.expected_result,
    actualResult: f.actual_result,
    errorDetails: (f.error_details || '').slice(0, 800),
    evidenceRef: f.screenshot_path || f.response_payload || f.trace_path || 'Execution log',
  }));

  const prompt = `
Analyze these ${failedExecutions.length} failed test execution(s) from run ${runId} against OWASP Juice Shop:
${JSON.stringify(failureSummaries, null, 2)}

Return a JSON object:
{
  "defects": [
    {
      "executionId": 123,
      "title": "concise defect title",
      "description": "technical summary of what failed and why",
      "reproductionSteps": ["step 1", "step 2"],
      "expectedResult": "expected behavior",
      "actualResult": "observed behavior",
      "severity": "Critical | High | Medium | Low",
      "priority": "P0 | P1 | P2 | P3",
      "classification": "Product Bug | Test Automation Issue | Environment Issue | Test Data Issue",
      "confidenceScore": 0.85,
      "suggestedAction": "specific recommended next step"
    }
  ]
}
`;

  const aiResult = await callGeminiStructured({
    systemInstruction: SYSTEM_INSTRUCTION,
    prompt,
  });

  if (aiResult.ok && aiResult.data && Array.isArray(aiResult.data.defects)) {
    saveDefects(db, runId, aiResult.data.defects, failedExecutions, 'ai', now);

    db.prepare(`
      INSERT INTO ai_evaluations (run_id, agent_name, model, latency_ms, prompt_tokens, output_tokens, status, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      runId,
      'Defect Triage Agent',
      aiResult.model,
      aiResult.latencyMs,
      aiResult.promptTokens,
      aiResult.outputTokens,
      'Success',
      `Triaged ${aiResult.data.defects.length} defect(s) via AI (${aiResult.model}).`,
      now
    );

    return {
      aiUsed: true,
      defectsCreated: aiResult.data.defects.length,
      model: aiResult.model,
      latencyMs: aiResult.latencyMs,
    };
  }

  // Record honest AI unavailability and apply transparent rule-based classification
  db.prepare(`
    INSERT INTO ai_evaluations (run_id, agent_name, model, latency_ms, prompt_tokens, output_tokens, status, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    runId,
    'Defect Triage Agent',
    aiResult.model,
    aiResult.latencyMs,
    0,
    0,
    'Unavailable',
    aiResult.error || 'Using rule-based triage fallback',
    now
  );

  const ruleDefects = failedExecutions.map((f) => ruleBasedClassify(f));
  saveDefects(db, runId, ruleDefects, failedExecutions, 'rule-based', now);

  return {
    aiUsed: false,
    defectsCreated: ruleDefects.length,
    warning: aiResult.error,
  };
}

function ruleBasedClassify(exec) {
  const err = `${exec.error_details || ''} ${exec.actual_result || ''}`.toLowerCase();
  let classification = 'Product Bug';
  let severity = 'High';
  let priority = 'P1';
  let confidenceScore = 0.72;
  let suggestedAction = 'Inspect endpoint/UI behavior and fix underlying defect.';

  if (err.includes('econnrefused') || err.includes('etimedout') || err.includes('net::err_connection')) {
    classification = 'Environment Issue';
    severity = 'High';
    priority = 'P1';
    confidenceScore = 0.92;
    suggestedAction = 'Verify OWASP Juice Shop container is running and reachable at targetUrl.';
  } else if (err.includes('timeout') || err.includes('waiting for locator') || err.includes('strict mode violation')) {
    classification = 'Test Automation Issue';
    severity = 'Medium';
    priority = 'P2';
    confidenceScore = 0.81;
    suggestedAction = 'Review Playwright locator stability or page load timing.';
  } else if (err.includes('already exists') || err.includes('must be unique')) {
    classification = 'Test Data Issue';
    severity = 'Low';
    priority = 'P3';
    confidenceScore = 0.85;
    suggestedAction = 'Use unique generated test data per execution run.';
  } else if (exec.status_code >= 500) {
    classification = 'Product Bug';
    severity = 'Critical';
    priority = 'P0';
    confidenceScore = 0.88;
    suggestedAction = 'Investigate server 5xx error logs in OWASP Juice Shop.';
  }

  return {
    executionId: exec.id,
    title: `${exec.suite_type.toUpperCase()} Failure: ${exec.test_name}`,
    description: `Automated rule-based triage for failed ${exec.suite_type.toUpperCase()} test "${exec.test_name}".`,
    reproductionSteps: [
      `Execute ${exec.suite_type.toUpperCase()} test "${exec.test_name}"`,
      exec.endpoint ? `Target: ${exec.method || 'GET'} ${exec.endpoint}` : 'Observe browser UI interaction',
    ],
    expectedResult: exec.expected_result || 'Test assertion passes',
    actualResult: exec.actual_result || exec.error_details || 'Test failed',
    severity,
    priority,
    classification,
    confidenceScore,
    suggestedAction,
  };
}

function saveDefects(db, runId, defectsList, failedExecutions, source, now) {
  const execMap = new Map(failedExecutions.map((e) => [e.id, e]));
  const insert = db.prepare(`
    INSERT INTO defects (
      id, run_id, execution_id, title, description, reproduction_steps,
      expected_result, actual_result, severity, priority, classification,
      confidence_score, suggested_action, evidence_ref, source, approval_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)
  `);

  const tx = db.transaction(() => {
    defectsList.forEach((d, idx) => {
      const exec = execMap.get(d.executionId) || failedExecutions[idx];
      const runSuffix = runId.split('-').pop().toUpperCase();
      const defectId = `DEF-${runSuffix}-${String(idx + 1).padStart(2, '0')}`;
      const stepsStr = Array.isArray(d.reproductionSteps)
        ? JSON.stringify(d.reproductionSteps)
        : String(d.reproductionSteps || '');
      const evidenceRef =
        exec?.screenshot_path || exec?.trace_path || exec?.response_payload || exec?.endpoint || 'Execution Log';

      insert.run(
        defectId,
        runId,
        exec?.id || null,
        d.title || 'Untitled Defect',
        d.description || '',
        stepsStr,
        d.expectedResult || '',
        d.actualResult || '',
        d.severity || 'Medium',
        d.priority || 'P2',
        d.classification || 'Product Bug',
        Number(d.confidenceScore ?? 0.75),
        d.suggestedAction || '',
        evidenceRef,
        source,
        now
      );
    });
  });
  tx();
}
