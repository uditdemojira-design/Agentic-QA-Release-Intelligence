import { callGeminiStructured } from '../services/geminiClient.js';
import { evaluateDeterministicReleaseGate } from '../services/releaseRules.js';
import { getDb } from '../db/database.js';

const SYSTEM_INSTRUCTION = `You are a Principal Release Manager & Release Intelligence Agent.
You are given deterministic release gate metrics, blockers, and Release Risk Radar items computed from real test executions.
Your job is to synthesize a clear, executive-ready reasoning narrative explaining the evidence behind the deterministic verdict.
Do NOT invent numbers or override the deterministic verdict. Return strictly valid JSON.`;

/**
 * Agent 5: Release Intelligence Agent
 * Combines deterministic release-gate evaluation with Gemini executive reasoning.
 *
 * @param {Object} params
 * @param {string} params.runId
 */
export async function runReleaseIntelligenceAgent({ runId }) {
  const db = getDb();
  const now = new Date().toISOString();

  const gate = evaluateDeterministicReleaseGate(runId);

  let reasoning = buildDeterministicReasoning(gate);
  let aiUsed = false;

  const prompt = `
Deterministic Release Gate Evaluation for Run ${runId}:
- Verdict: ${gate.verdict}
- Confidence Score: ${gate.confidenceScore}%
- Metrics: ${JSON.stringify(gate.metrics)}
- Blockers: ${JSON.stringify(gate.blockers)}
- Risk Radar: ${JSON.stringify(gate.riskRadar)}

Return JSON:
{
  "executiveSummary": "2-3 sentence executive summary citing exact counts and blockers",
  "evidenceHighlights": ["bullet 1", "bullet 2", "bullet 3"],
  "releaseConditions": ["condition or next step 1"]
}
`;

  const aiResult = await callGeminiStructured({
    systemInstruction: SYSTEM_INSTRUCTION,
    prompt,
  });

  if (aiResult.ok && aiResult.data) {
    aiUsed = true;
    const highlights = (aiResult.data.evidenceHighlights || []).map((h) => `• ${h}`).join('\n');
    const conditions = (aiResult.data.releaseConditions || []).map((c) => `• ${c}`).join('\n');
    reasoning = `${aiResult.data.executiveSummary || ''}\n\nEvidence Highlights:\n${highlights}\n\nRecommended Next Steps:\n${conditions}`;

    db.prepare(`
      INSERT INTO ai_evaluations (run_id, agent_name, model, latency_ms, prompt_tokens, output_tokens, status, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      runId,
      'Release Intelligence Agent',
      aiResult.model,
      aiResult.latencyMs,
      aiResult.promptTokens,
      aiResult.outputTokens,
      'Success',
      `Synthesized release recommendation (${gate.verdict}) via AI (${aiResult.model}).`,
      now
    );
  } else {
    db.prepare(`
      INSERT INTO ai_evaluations (run_id, agent_name, model, latency_ms, prompt_tokens, output_tokens, status, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      runId,
      'Release Intelligence Agent',
      aiResult.model,
      aiResult.latencyMs,
      0,
      0,
      'Unavailable',
      aiResult.error || 'Deterministic rule-based reasoning used.',
      now
    );
  }

  db.prepare('DELETE FROM release_decisions WHERE run_id = ?').run(runId);
  db.prepare(`
    INSERT INTO release_decisions (
      run_id, verdict, confidence_score, score_breakdown, blockers,
      risk_radar, reasoning, ai_used, human_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)
  `).run(
    runId,
    gate.verdict,
    gate.confidenceScore,
    JSON.stringify(gate.scoreBreakdown),
    JSON.stringify(gate.blockers),
    JSON.stringify(gate.riskRadar),
    reasoning,
    aiUsed ? 1 : 0,
    now
  );

  return {
    ...gate,
    reasoning,
    aiUsed,
  };
}

function buildDeterministicReasoning(gate) {
  const { metrics, blockers, riskRadar, verdict, confidenceScore } = gate;
  const parts = [
    `Deterministic Release Gate Verdict: ${verdict} (Confidence Score: ${confidenceScore}%).`,
    `Executed ${metrics.totalTests} total tests (${metrics.apiCount} API, ${metrics.uiCount} UI): ${metrics.passedTests} passed, ${metrics.failedTests} failed, ${metrics.skippedTests} skipped (${metrics.passRate}% pass rate).`,
  ];

  if (blockers.length > 0) {
    parts.push(
      `Release Blockers (${blockers.length}): ` +
        blockers.map((b) => `[${b.type}] ${b.title}`).join('; ')
    );
  } else {
    parts.push('No blocking critical defects or threshold violations detected.');
  }

  if (riskRadar.length > 0) {
    parts.push(`Release Risk Radar identified ${riskRadar.length} risk item(s) requiring QA Lead review.`);
  }

  return parts.join('\n\n');
}
