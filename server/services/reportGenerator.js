import { chromium } from 'playwright';
import { getDb } from '../db/database.js';
import { evaluateDeterministicReleaseGate } from './releaseRules.js';

/**
 * Generates downloadable JSON, executive HTML, or real PDF reports for any workflow run.
 * @param {string} runId
 * @param {'test-cases'|'api'|'ui'|'defects'|'release'|'ai-evaluation'} type
 * @param {'html'|'json'|'pdf'} format
 */
export async function buildReport(runId, type, format = 'html') {
  const db = getDb();
  const run = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(runId);
  if (!run) {
    throw new Error(`Run ${runId} not found`);
  }

  let payload = {};
  let title = 'QA Report';
  let bodyHtml = '';

  switch (type) {
    case 'test-cases': {
      title = `Test Design Report — ${run.release_id}`;
      const testCases = db.prepare('SELECT * FROM test_cases WHERE run_id = ? ORDER BY code ASC').all(runId);
      payload = { run, testCases };
      bodyHtml = renderTestCasesHtml(run, testCases);
      break;
    }
    case 'api': {
      title = `API Execution Report — ${run.release_id}`;
      const executions = db
        .prepare("SELECT * FROM test_executions WHERE run_id = ? AND suite_type = 'api'")
        .all(runId);
      payload = { run, executions };
      bodyHtml = renderExecutionsHtml(executions, 'API');
      break;
    }
    case 'ui': {
      title = `UI Automation Report — ${run.release_id}`;
      const executions = db
        .prepare("SELECT * FROM test_executions WHERE run_id = ? AND suite_type = 'ui'")
        .all(runId);
      payload = { run, executions };
      bodyHtml = renderExecutionsHtml(executions, 'UI E2E');
      break;
    }
    case 'defects': {
      title = `Defect Intelligence Report — ${run.release_id}`;
      const defects = db.prepare('SELECT * FROM defects WHERE run_id = ?').all(runId);
      payload = { run, defects };
      bodyHtml = renderDefectsHtml(defects);
      break;
    }
    case 'release': {
      title = `Release Readiness Report — ${run.release_id}`;
      const decision = db
        .prepare('SELECT * FROM release_decisions WHERE run_id = ? ORDER BY id DESC LIMIT 1')
        .get(runId);
      const approvals = db.prepare('SELECT * FROM approvals WHERE run_id = ? ORDER BY id ASC').all(runId);
      const gate = evaluateDeterministicReleaseGate(runId);
      payload = { run, decision, approvals, gate };
      bodyHtml = renderReleaseHtml(run, decision, approvals, gate);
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
      const totalCases = db
        .prepare('SELECT COUNT(*) as c FROM test_cases WHERE run_id = ?')
        .get(runId).c;
      const totalDefects = db
        .prepare('SELECT COUNT(*) as c FROM defects WHERE run_id = ?')
        .get(runId).c;
      const limitations = [
        'AI-generated test cases and defect classifications are advisory only and require mandatory QA Lead approval.',
        'Release Confidence Score and GO/NO-GO verdicts are computed strictly by deterministic rules, never arbitrary AI percentages.',
        'When the AI provider is unavailable, non-AI baselines are explicitly labeled and never presented as AI findings.',
      ];
      payload = {
        run,
        evaluations,
        humanCorrections: { editedTestCases: humanEditedCases, reclassifiedDefects },
        limitations,
      };
      bodyHtml = renderAiEvaluationHtml(evaluations, {
        editedTestCases: humanEditedCases,
        reclassifiedDefects,
        totalCases,
        totalDefects,
      }, limitations);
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

  const html = wrapHtmlDocument(title, run, bodyHtml, format === 'pdf');

  if (format === 'pdf') {
    const pdfBuffer = await renderPdfFromHtml(html);
    return {
      contentType: 'application/pdf',
      filename: `${run.release_id}-${type}.pdf`,
      content: pdfBuffer,
    };
  }

  return {
    contentType: 'text/html; charset=utf-8',
    filename: `${run.release_id}-${type}.html`,
    content: html,
  };
}

async function renderPdfFromHtml(html) {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '14mm', right: '12mm', bottom: '14mm', left: '12mm' },
    });
    return pdfBuffer;
  } finally {
    await browser.close();
  }
}

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function badge(text) {
  const t = String(text || 'Pending');
  let cls = 'badge-neutral';
  if (['GO', 'passed', 'Passed', 'Approved', 'Success', 'Completed'].includes(t)) cls = 'badge-green';
  else if (['NO-GO', 'failed', 'Failed', 'Rejected', 'Critical', 'High'].includes(t)) cls = 'badge-red';
  else if (['GO WITH RISKS', 'Medium', 'Warning', 'Awaiting Human Approval', 'Unavailable', 'Fallback Used'].includes(t)) cls = 'badge-amber';
  else if (['Low', 'Product Bug', 'Test Automation Issue'].includes(t)) cls = 'badge-blue';
  return `<span class="badge ${cls}">${esc(t)}</span>`;
}

function renderReleaseHtml(run, decision, approvals, gate) {
  const verdict = decision?.verdict || gate.verdict;
  const score = decision?.confidence_score ?? gate.confidenceScore;
  const humanStatus = decision?.human_status || 'Pending';
  const breakdown = decision ? JSON.parse(decision.score_breakdown || '[]') : gate.scoreBreakdown;
  const blockers = decision ? JSON.parse(decision.blockers || '[]') : gate.blockers;
  const risks = decision ? JSON.parse(decision.risk_radar || '[]') : gate.riskRadar;
  const reasoning = decision?.reasoning || 'Deterministic release gate evaluation.';
  const m = gate.metrics;

  return `
    <div class="summary-grid">
      <div class="kpi"><div class="kpi-label">Release Verdict</div><div class="kpi-val">${badge(verdict)}</div></div>
      <div class="kpi"><div class="kpi-label">Confidence Score</div><div class="kpi-val">${score}%</div></div>
      <div class="kpi"><div class="kpi-label">Human Sign-off</div><div class="kpi-val">${badge(humanStatus)}</div></div>
      <div class="kpi"><div class="kpi-label">Test Pass Rate</div><div class="kpi-val">${m.passedTests}/${m.totalTests} (${m.passRate}%)</div></div>
    </div>

    <div class="section">
      <h2>Executive Summary & Reasoning</h2>
      <div class="narrative">${esc(reasoning).replace(/\n/g, '<br/>')}</div>
    </div>

    <div class="section">
      <h2>Transparent Confidence Score Breakdown</h2>
      <table>
        <thead><tr><th>Rule</th><th>Impact</th><th>Detail</th></tr></thead>
        <tbody>
          ${breakdown.map((b) => `<tr><td><strong>${esc(b.rule)}</strong></td><td>${b.delta > 0 ? `+${b.delta}` : b.delta}</td><td>${esc(b.detail)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>

    <div class="section">
      <h2>Release Blockers (${blockers.length})</h2>
      ${
        blockers.length === 0
          ? '<p class="ok-note">No blocking defects or critical threshold failures detected.</p>'
          : `<table><thead><tr><th>Type</th><th>ID</th><th>Blocker</th><th>Reason</th></tr></thead><tbody>${blockers
              .map((b) => `<tr><td>${badge(b.type)}</td><td><code>${esc(b.id)}</code></td><td>${esc(b.title)}</td><td>${esc(b.reason)}</td></tr>`)
              .join('')}</tbody></table>`
      }
    </div>

    <div class="section">
      <h2>Release Risk Radar (${risks.length})</h2>
      ${
        risks.length === 0
          ? '<p class="ok-note">Zero active release risks identified.</p>'
          : `<table><thead><tr><th>Category</th><th>Severity</th><th>Description</th><th>Recommended Action</th></tr></thead><tbody>${risks
              .map((r) => `<tr><td><strong>${esc(r.category)}</strong></td><td>${badge(r.severity)}</td><td>${esc(r.description)}</td><td>${esc(r.recommendedAction)}</td></tr>`)
              .join('')}</tbody></table>`
      }
    </div>

    <div class="section">
      <h2>Human-in-the-Loop Governance Audit Trail</h2>
      ${
        approvals.length === 0
          ? '<p class="muted">No human checkpoints recorded yet.</p>'
          : `<table><thead><tr><th>Checkpoint</th><th>Decision</th><th>Reviewer</th><th>Comments</th><th>Timestamp</th></tr></thead><tbody>${approvals
              .map((a) => `<tr><td><strong>${esc(a.checkpoint)}</strong></td><td>${badge(a.human_decision)}</td><td>${esc(a.reviewer_name)}</td><td>${esc(a.comments || '—')}</td><td>${new Date(a.created_at).toLocaleString()}</td></tr>`)
              .join('')}</tbody></table>`
      }
    </div>
  `;
}

function renderAiEvaluationHtml(evaluations, corrections, limitations) {
  const totalLatency = evaluations.reduce((s, e) => s + (e.latency_ms || 0), 0);
  const totalTokens = evaluations.reduce((s, e) => s + (e.prompt_tokens || 0) + (e.output_tokens || 0), 0);
  const successCount = evaluations.filter((e) => e.status === 'Success').length;
  const fallbackCount = evaluations.length - successCount;

  const friendlyNote = (ev) => {
    const note = ev.notes || '';
    if (ev.status === 'Success') {
      return note.replace(/via Gemini\./i, `via ${ev.model}.`);
    }
    if (note.includes('API_KEY is not configured')) {
      return 'AI API key not active on server — safely used deterministic rule-based fallback.';
    }
    if (note.toLowerCase().includes('json') || note.includes('failed_generation')) {
      return 'AI response format error — safely fell back to deterministic rule-based classification.';
    }
    return note || 'Fallback used.';
  };

  const summaryText =
    evaluations.length === 0
      ? 'No AI agent calls were executed in this run. All checks ran using deterministic automation and rule-based gates.'
      : `Across ${evaluations.length} AI agent step(s), ${successCount} succeeded via LLM (${(totalLatency / 1000).toFixed(2)}s total, ${totalTokens.toLocaleString()} tokens) and ${fallbackCount} used deterministic fallback. The QA Lead edited ${corrections.editedTestCases} of ${corrections.totalCases} test case(s) and reclassified ${corrections.reclassifiedDefects} of ${corrections.totalDefects} defect(s).`;

  return `
    <div class="summary-grid">
      <div class="kpi"><div class="kpi-label">AI Success Rate</div><div class="kpi-val">${successCount} / ${evaluations.length}</div></div>
      <div class="kpi"><div class="kpi-label">Total AI Time</div><div class="kpi-val">${(totalLatency / 1000).toFixed(2)}s</div></div>
      <div class="kpi"><div class="kpi-label">Total Tokens Used</div><div class="kpi-val">${totalTokens.toLocaleString()}</div></div>
      <div class="kpi"><div class="kpi-label">Human Corrections</div><div class="kpi-val">${corrections.editedTestCases} cases • ${corrections.reclassifiedDefects} defects</div></div>
    </div>

    <div class="section" style="margin-top: 14px;">
      <h2>Executive Summary (Plain English)</h2>
      <div class="narrative">${esc(summaryText)}</div>
    </div>

    <div class="section" style="margin-top: 16px;">
      <h2>How Each AI Agent Performed</h2>
      ${
        evaluations.length === 0
          ? '<p class="muted">No AI agent invocations were recorded in this run.</p>'
          : `<table><thead><tr><th>Agent</th><th>Model</th><th>Outcome</th><th>Time</th><th>Tokens (In / Out)</th><th>What Happened</th></tr></thead><tbody>${evaluations
              .map((e) => `<tr><td><strong>${esc(e.agent_name)}</strong></td><td><code>${esc(e.model)}</code></td><td>${badge(e.status === 'Success' ? 'Success' : 'Fallback Used')}</td><td>${(e.latency_ms / 1000).toFixed(2)}s</td><td>${e.prompt_tokens} / ${e.output_tokens}</td><td>${esc(friendlyNote(e))}</td></tr>`)
              .join('')}</tbody></table>`
      }
    </div>

    <div class="section" style="margin-top: 16px;">
      <h2>Human Oversight & Quality Governance</h2>
      <table>
        <thead><tr><th>Checkpoint</th><th>Human Corrections</th><th>Why Human Review Matters</th></tr></thead>
        <tbody>
          <tr><td><strong>Checkpoint 1:</strong> Test Design Review</td><td>${corrections.editedTestCases} / ${corrections.totalCases} edited</td><td>Ensures AI-generated scenarios match real business flows before running tests.</td></tr>
          <tr><td><strong>Checkpoint 2:</strong> Defect Triage Review</td><td>${corrections.reclassifiedDefects} / ${corrections.totalDefects} reclassified</td><td>Prevents AI from mislabeling automation/environment issues as Product Bugs.</td></tr>
        </tbody>
      </table>
    </div>

    <div class="section" style="margin-top: 16px;">
      <h2>What We Never Trust AI To Do Alone</h2>
      <ul>${limitations.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    </div>
  `;
}

function renderTestCasesHtml(run, testCases) {
  return `
    <div class="summary-grid">
      <div class="kpi"><div class="kpi-label">Total Test Cases</div><div class="kpi-val">${testCases.length}</div></div>
      <div class="kpi"><div class="kpi-label">Approved</div><div class="kpi-val">${testCases.filter((t) => t.approval_status === 'Approved').length}</div></div>
      <div class="kpi"><div class="kpi-label">Positive / Negative / Boundary</div><div class="kpi-val">${testCases.filter((t) => t.test_type === 'Positive').length} / ${testCases.filter((t) => t.test_type === 'Negative').length} / ${testCases.filter((t) => t.test_type === 'Boundary').length}</div></div>
      <div class="kpi"><div class="kpi-label">Human Edited</div><div class="kpi-val">${testCases.filter((t) => t.edited_by_human === 1).length}</div></div>
    </div>
    <div class="section">
      <h2>Requirement</h2>
      <div class="narrative">${esc(run.requirement).replace(/\n/g, '<br/>')}</div>
    </div>
    <div class="section">
      <h2>Designed Test Suite</h2>
      <table>
        <thead><tr><th>ID</th><th>Scenario</th><th>Type</th><th>Priority</th><th>Expected Result</th><th>Source</th><th>Status</th></tr></thead>
        <tbody>
          ${testCases.map((tc) => `<tr><td><code>${esc(tc.code)}</code></td><td><strong>${esc(tc.scenario)}</strong></td><td>${esc(tc.test_type)}</td><td>${badge(tc.priority)}</td><td>${esc(tc.expected_result)}</td><td>${esc(tc.source)}</td><td>${badge(tc.approval_status)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderExecutionsHtml(executions, label) {
  const passed = executions.filter((e) => e.status === 'passed').length;
  const failed = executions.filter((e) => e.status === 'failed').length;
  const passRate = executions.length ? ((passed / executions.length) * 100).toFixed(1) : '0';
  return `
    <div class="summary-grid">
      <div class="kpi"><div class="kpi-label">Total ${label} Tests</div><div class="kpi-val">${executions.length}</div></div>
      <div class="kpi"><div class="kpi-label">Passed</div><div class="kpi-val">${passed}</div></div>
      <div class="kpi"><div class="kpi-label">Failed</div><div class="kpi-val">${failed}</div></div>
      <div class="kpi"><div class="kpi-label">Pass Rate</div><div class="kpi-val">${passRate}%</div></div>
    </div>
    <div class="section">
      <h2>${label} Execution Results</h2>
      <table>
        <thead><tr><th>Test Name</th>${label === 'API' ? '<th>Method</th><th>Endpoint</th><th>HTTP</th>' : ''}<th>Duration</th><th>Status</th><th>Actual Result</th></tr></thead>
        <tbody>
          ${executions
            .map(
              (e) =>
                `<tr><td><strong>${esc(e.test_name)}</strong></td>${
                  label === 'API' ? `<td><code>${esc(e.method)}</code></td><td><code>${esc(e.endpoint)}</code></td><td>${e.status_code ?? '-'}</td>` : ''
                }<td>${e.duration_ms} ms</td><td>${badge(e.status)}</td><td>${esc(e.actual_result)}</td></tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderDefectsHtml(defects) {
  return `
    <div class="summary-grid">
      <div class="kpi"><div class="kpi-label">Total Defects</div><div class="kpi-val">${defects.length}</div></div>
      <div class="kpi"><div class="kpi-label">Critical / High</div><div class="kpi-val">${defects.filter((d) => d.severity === 'Critical' || d.severity === 'High').length}</div></div>
      <div class="kpi"><div class="kpi-label">Approved</div><div class="kpi-val">${defects.filter((d) => d.approval_status === 'Approved').length}</div></div>
      <div class="kpi"><div class="kpi-label">Pending Review</div><div class="kpi-val">${defects.filter((d) => d.approval_status === 'Pending').length}</div></div>
    </div>
    <div class="section">
      <h2>Triaged Defects</h2>
      ${
        defects.length === 0
          ? '<p class="ok-note">Zero defects recorded in this workflow run.</p>'
          : `<table><thead><tr><th>ID</th><th>Title</th><th>Classification</th><th>Severity</th><th>Confidence</th><th>Review</th><th>Suggested Action</th></tr></thead><tbody>${defects
              .map((d) => `<tr><td><code>${esc(d.id)}</code></td><td><strong>${esc(d.title)}</strong></td><td>${badge(d.reclassified_to || d.classification)}</td><td>${badge(d.severity)}</td><td>${Math.round((d.confidence_score || 0) * 100)}%</td><td>${badge(d.approval_status)}</td><td>${esc(d.suggested_action)}</td></tr>`)
              .join('')}</tbody></table>`
      }
    </div>
  `;
}

function wrapHtmlDocument(title, run, bodyHtml, isPdf = false) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${esc(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #070B14; color: #E2E8F0; margin: 0; padding: ${isPdf ? '0' : '32px'}; line-height: 1.5; }
    .container { max-width: 1120px; margin: 0 auto; background: #0D1322; border: 1px solid #1E293B; border-radius: ${isPdf ? '10px' : '14px'}; padding: ${isPdf ? '24px' : '32px'}; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 1px solid #1E293B; padding-bottom: 18px; margin-bottom: 22px; }
    .brand { font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #38BDF8; margin-bottom: 6px; }
    h1 { margin: 0; font-size: 22px; color: #F8FAFC; }
    .meta { color: #94A3B8; font-size: 12px; margin-top: 6px; }
    .print-btn { background: #2563EB; color: #fff; border: none; border-radius: 8px; padding: 9px 16px; font-size: 13px; font-weight: 600; cursor: pointer; display: ${isPdf ? 'none' : 'inline-block'}; }
    .summary-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 22px; }
    .kpi { background: #090E1A; border: 1px solid #1E293B; border-radius: 10px; padding: 14px; break-inside: avoid; }
    .kpi-label { font-size: 11px; color: #94A3B8; margin-bottom: 6px; }
    .kpi-val { font-size: 17px; font-weight: 700; color: #F8FAFC; }
    .section { margin-top: 22px; break-inside: avoid; }
    h2 { font-size: 15px; color: #F1F5F9; margin: 0 0 10px; border-left: 3px solid #3B82F6; padding-left: 10px; }
    .narrative { background: #090E1A; border: 1px solid #1E293B; border-radius: 10px; padding: 14px; font-size: 13px; color: #CBD5E1; }
    table { width: 100%; border-collapse: collapse; background: #090E1A; border: 1px solid #1E293B; border-radius: 10px; overflow: hidden; font-size: 12px; }
    th, td { padding: 10px 12px; text-align: left; border-bottom: 1px solid #1E293B; vertical-align: top; }
    th { background: #0F172A; color: #94A3B8; font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.03em; }
    code { background: #1E293B; color: #38BDF8; padding: 2px 6px; border-radius: 4px; font-size: 11px; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 600; white-space: nowrap; }
    .badge-green { background: rgba(16,185,129,0.18); color: #34D399; border: 1px solid rgba(16,185,129,0.35); }
    .badge-red { background: rgba(239,68,68,0.18); color: #F87171; border: 1px solid rgba(239,68,68,0.35); }
    .badge-amber { background: rgba(245,158,11,0.18); color: #FBBF24; border: 1px solid rgba(245,158,11,0.35); }
    .badge-blue { background: rgba(59,130,246,0.18); color: #60A5FA; border: 1px solid rgba(59,130,246,0.35); }
    .badge-neutral { background: rgba(148,163,184,0.15); color: #CBD5E1; border: 1px solid rgba(148,163,184,0.3); }
    .ok-note { color: #34D399; font-size: 13px; }
    .muted { color: #94A3B8; font-size: 13px; }
    ul { margin: 0; padding-left: 20px; color: #CBD5E1; font-size: 13px; }
    li { margin-bottom: 6px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <div class="brand">Agentic QA Command Center • Executive Report</div>
        <h1>${esc(title)}</h1>
        <div class="meta">Release: <strong>${esc(run.release_id)}</strong> • Target: ${esc(run.target_url)} • Generated: ${new Date().toLocaleString()}</div>
      </div>
      <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
    </div>
    ${bodyHtml}
  </div>
</body>
</html>`;
}
