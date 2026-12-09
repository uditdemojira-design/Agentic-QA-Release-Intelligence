import { getDb } from '../db/database.js';
import { evaluateDeterministicReleaseGate } from './releaseRules.js';

/**
 * Generates downloadable JSON or clean enterprise HTML reports for any workflow run.
 * @param {string} runId
 * @param {'test-cases'|'api'|'ui'|'defects'|'release'|'ai-evaluation'} type
 * @param {'html'|'json'} format
 */
export function buildReport(runId, type, format = 'html') {
  const db = getDb();
  const run = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
  if (!run) {
    throw new Error(`Run ${runId} not found`);
  }

  let payload = {};
  let title = 'QA Report';

  switch (type) {
    case 'test-cases': {
      title = `Test Design Report — ${run.release_id}`;
      payload = {
        run,
        testCases: db.prepare('SELECT * FROM test_cases WHERE run_id = ?').all(runId),
      };
      break;
    }
    case 'api': {
      title = `API Execution Report — ${run.release_id}`;
      payload = {
        run,
        executions: db
          .prepare("SELECT * FROM test_executions WHERE run_id = ? AND suite_type = 'api'")
          .all(runId),
      };
      break;
    }
    case 'ui': {
      title = `UI Automation Report — ${run.release_id}`;
      payload = {
        run,
        executions: db
          .prepare("SELECT * FROM test_executions WHERE run_id = ? AND suite_type = 'ui'")
          .all(runId),
      };
      break;
    }
    case 'defects': {
      title = `Defect Intelligence Report — ${run.release_id}`;
      payload = {
        run,
        defects: db.prepare('SELECT * FROM defects WHERE run_id = ?').all(runId),
      };
      break;
    }
    case 'release': {
      title = `Release Readiness Report — ${run.release_id}`;
      const decision = db
        .prepare('SELECT * FROM release_decisions WHERE run_id = ? ORDER BY id DESC LIMIT 1')
        .get(runId);
      const approvals = db.prepare('SELECT * FROM approvals WHERE run_id = ?').all(runId);
      const gate = evaluateDeterministicReleaseGate(runId);
      payload = { run, decision, approvals, gate };
      break;
    }
    case 'ai-evaluation': {
      title = `AI Evaluation & Trust Report — ${run.release_id}`;
      const evaluations = db.prepare('SELECT * FROM ai_evaluations WHERE run_id = ?').all(runId);
      const humanEditedCases = db
        .prepare('SELECT COUNT(*) as c FROM test_cases WHERE run_id = ? AND edited_by_human = 1')
        .get(runId).c;
      const reclassifiedDefects = db
        .prepare('SELECT COUNT(*) as c FROM defects WHERE run_id = ? AND reclassified_to IS NOT NULL')
        .get(runId).c;
      payload = {
        run,
        evaluations,
        humanCorrections: {
          editedTestCases: humanEditedCases,
          reclassifiedDefects,
        },
        limitations: [
          'AI outputs require mandatory QA Lead approval at 3 checkpoints.',
          'Deterministic release-gate rules override any subjective narrative.',
          'When Gemini API is unavailable, non-AI baseline/rule fallbacks are explicitly labeled.',
        ],
      };
      break;
    }
    default:
      throw new Error(`Unsupported report type: ${type}`);
  }

  if (format === 'json') {
    return {
      contentType: 'application/json',
      filename: `${run.release_id}-${type}.json`,
      content: JSON.stringify(payload, null, 2),
    };
  }

  return {
    contentType: 'text/html; charset=utf-8',
    filename: `${run.release_id}-${type}.html`,
    content: renderHtmlReport(title, payload),
  };
}

function renderHtmlReport(title, payload) {
  const escapedJson = JSON.stringify(payload, null, 2)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b1120; color: #e2e8f0; margin: 0; padding: 32px; }
    .container { max-width: 1080px; margin: 0 auto; background: #111827; border: 1px solid #1e293b; border-radius: 12px; padding: 28px; }
    h1 { margin-top: 0; color: #f8fafc; font-size: 22px; }
    .meta { color: #94a3b8; font-size: 13px; margin-bottom: 20px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #1d4ed8; color: #fff; font-size: 12px; font-weight: 600; }
    pre { background: #020617; border: 1px solid #1e293b; border-radius: 8px; padding: 16px; overflow-x: auto; font-size: 12px; line-height: 1.5; color: #cbd5e1; }
    @media print { body { background: #fff; color: #111; } .container { border: none; background: #fff; } pre { background: #f8fafc; color: #111; } }
  </style>
</head>
<body>
  <div class="container">
    <span class="badge">Agentic QA Command Center</span>
    <h1>${title}</h1>
    <div class="meta">Generated at ${new Date().toISOString()} • Target: ${payload.run?.target_url || 'N/A'} • Run ID: ${payload.run?.id || 'N/A'}</div>
    <pre>${escapedJson}</pre>
  </div>
</body>
</html>`;
}
