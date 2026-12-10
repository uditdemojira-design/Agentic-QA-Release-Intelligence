import { getDb, getSettingsMap } from '../db/database.js';

/**
 * Computes the deterministic Release Confidence Score, Verdict, Blockers,
 * and Release Risk Radar strictly from actual SQLite execution and defect records.
 *
 * Score Formula (100-point scale):
 *  - Base: 100
 *  - Open/unapproved Critical defect: -30 each
 *  - Open/unapproved High defect: -15 each
 *  - Open/unapproved Medium defect: -5 each
 *  - Failed API test ratio impact: -(failedApi / totalApi) * 25
 *  - Failed UI test ratio impact: -(failedUi / totalUi) * 25
 *  - Coverage gap penalty (if API < minApiTests or UI < minUiTests): -10
 *
 * @param {string} runId
 * @returns {Object}
 */
export function evaluateDeterministicReleaseGate(runId) {
  const db = getDb();
  const settings = getSettingsMap();
  const minApiTests = Number(settings.minApiTests || 15);
  const minUiTests = Number(settings.minUiTests || 10);

  const executions = db
    .prepare('SELECT * FROM test_executions WHERE run_id = ?')
    .all(runId);

  const defects = db
    .prepare('SELECT * FROM defects WHERE run_id = ?')
    .all(runId);

  const testCases = db
    .prepare('SELECT * FROM test_cases WHERE run_id = ?')
    .all(runId);

  const apiTests = executions.filter((e) => e.suite_type === 'api');
  const uiTests = executions.filter((e) => e.suite_type === 'ui');

  const totalTests = executions.length;
  const passedTests = executions.filter((e) => e.status === 'passed').length;
  const failedTests = executions.filter((e) => e.status === 'failed').length;
  const skippedTests = executions.filter((e) => e.status === 'skipped').length;
  const passRate = totalTests > 0 ? Number(((passedTests / totalTests) * 100).toFixed(1)) : 0;

  const failedApi = apiTests.filter((e) => e.status === 'failed').length;
  const failedUi = uiTests.filter((e) => e.status === 'failed').length;

  // Defects that are not explicitly rejected/resolved count as open risks
  const activeDefects = defects.filter((d) => d.approval_status !== 'Rejected');
  const criticalDefects = activeDefects.filter((d) => d.severity === 'Critical');
  const highDefects = activeDefects.filter((d) => d.severity === 'High');
  const mediumDefects = activeDefects.filter((d) => d.severity === 'Medium');
  const lowDefects = activeDefects.filter((d) => d.severity === 'Low');

  const unapprovedHighOrCritical = activeDefects.filter(
    (d) =>
      (d.severity === 'Critical' || d.severity === 'High') &&
      d.approval_status === 'Pending'
  );

  // Score calculation with transparent breakdown
  const breakdown = [];
  let score = 100;
  breakdown.push({ rule: 'Base Score', delta: 100, detail: 'Starting baseline' });

  if (criticalDefects.length > 0) {
    const delta = -(criticalDefects.length * 30);
    score += delta;
    breakdown.push({
      rule: 'Critical Defects',
      delta,
      detail: `${criticalDefects.length} active Critical defect(s) × -30`,
    });
  }

  if (highDefects.length > 0) {
    const delta = -(highDefects.length * 15);
    score += delta;
    breakdown.push({
      rule: 'High-Severity Defects',
      delta,
      detail: `${highDefects.length} active High defect(s) × -15`,
    });
  }

  if (mediumDefects.length > 0) {
    const delta = -(mediumDefects.length * 5);
    score += delta;
    breakdown.push({
      rule: 'Medium-Severity Defects',
      delta,
      detail: `${mediumDefects.length} active Medium defect(s) × -5`,
    });
  }

  if (apiTests.length > 0 && failedApi > 0) {
    const delta = -Math.round((failedApi / apiTests.length) * 25);
    score += delta;
    breakdown.push({
      rule: 'API Failure Impact',
      delta,
      detail: `${failedApi}/${apiTests.length} API tests failed (up to -25)`,
    });
  }

  if (uiTests.length > 0 && failedUi > 0) {
    const delta = -Math.round((failedUi / uiTests.length) * 25);
    score += delta;
    breakdown.push({
      rule: 'UI Failure Impact',
      delta,
      detail: `${failedUi}/${uiTests.length} UI tests failed (up to -25)`,
    });
  }

  const missingApiCoverage = apiTests.length < minApiTests;
  const missingUiCoverage = uiTests.length < minUiTests;
  if (missingApiCoverage || missingUiCoverage) {
    const delta = -10;
    score += delta;
    breakdown.push({
      rule: 'Coverage Threshold Penalty',
      delta,
      detail: `Minimum thresholds: API ${apiTests.length}/${minApiTests}, UI ${uiTests.length}/${minUiTests}`,
    });
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  // Identify deterministic blockers
  const blockers = [];
  for (const d of criticalDefects) {
    blockers.push({
      type: 'Critical Defect',
      id: d.id,
      title: d.title,
      reason: `Unresolved Critical defect (${d.reclassified_to || d.classification})`,
    });
  }
  for (const d of unapprovedHighOrCritical.filter((x) => x.severity === 'High')) {
    blockers.push({
      type: 'Unapproved High Defect',
      id: d.id,
      title: d.title,
      reason: 'High-severity defect has not been reviewed/approved by QA Lead',
    });
  }

  const criticalProductBugs = activeDefects.filter(
    (d) =>
      d.severity === 'High' &&
      (d.reclassified_to || d.classification) === 'Product Bug'
  );
  for (const d of criticalProductBugs) {
    if (!blockers.some((b) => b.id === d.id)) {
      blockers.push({
        type: 'High Product Bug',
        id: d.id,
        title: d.title,
        reason: 'Confirmed High-severity Product Bug',
      });
    }
  }

  const executedCount = passedTests + failedTests;
  const executedPassRate =
    executedCount > 0 ? Number(((passedTests / executedCount) * 100).toFixed(1)) : 0;

  if (totalTests === 0) {
    blockers.push({
      type: 'No Execution Evidence',
      id: 'EXEC-0',
      title: 'Zero tests executed',
      reason: 'Cannot approve a release without executed API and UI test evidence',
    });
  } else if (
    executedPassRate < 70 ||
    (executedPassRate < 80 && (criticalDefects.length > 0 || highDefects.length > 0))
  ) {
    blockers.push({
      type: 'Low Pass Rate',
      id: 'GATE-PASS-RATE',
      title: `Executed pass rate ${executedPassRate}% is below threshold`,
      reason: `${failedTests} of ${executedCount} executed tests failed`,
    });
  }

  // Deterministic verdict
  let verdict = 'GO';
  if (blockers.length > 0) {
    verdict = 'NO-GO';
  } else if (
    failedTests > 0 ||
    activeDefects.length > 0 ||
    missingApiCoverage ||
    missingUiCoverage ||
    skippedTests > 0
  ) {
    verdict = 'GO WITH RISKS';
  }

  const riskRadar = buildReleaseRiskRadar({
    runId,
    executions,
    defects: activeDefects,
    testCases,
    apiCount: apiTests.length,
    uiCount: uiTests.length,
    minApiTests,
    minUiTests,
  });

  return {
    verdict,
    confidenceScore: score,
    scoreBreakdown: breakdown,
    blockers,
    riskRadar,
    metrics: {
      totalTests,
      passedTests,
      failedTests,
      skippedTests,
      passRate,
      apiCount: apiTests.length,
      uiCount: uiTests.length,
      defectCounts: {
        total: activeDefects.length,
        critical: criticalDefects.length,
        high: highDefects.length,
        medium: mediumDefects.length,
        low: lowDefects.length,
      },
    },
  };
}

/**
 * Builds the Release Risk Radar items from real stored data across runs.
 */
export function buildReleaseRiskRadar({
  runId,
  executions,
  defects,
  testCases,
  apiCount,
  uiCount,
  minApiTests,
  minUiTests,
}) {
  const db = getDb();
  const risks = [];

  // 1. Open Critical & High Defects
  for (const d of defects.filter((x) => x.severity === 'Critical' || x.severity === 'High')) {
    risks.push({
      category: 'Open Critical/High Defect',
      description: `${d.id}: ${d.title}`,
      severity: d.severity,
      businessImpact:
        d.severity === 'Critical'
          ? 'Blocks core customer workflow or compromises release integrity.'
          : 'Degrades key user journey or requires immediate mitigation.',
      evidence: d.evidence_ref || d.actual_result,
      recommendedAction: d.suggested_action || 'Investigate root cause and fix before release.',
    });
  }

  // 2. Untested Critical / High Test Cases
  const criticalCases = testCases.filter(
    (tc) => tc.priority === 'Critical' || tc.priority === 'High'
  );
  const executedNames = new Set(executions.map((e) => e.test_name.toLowerCase()));
  const untestedCritical = criticalCases.filter(
    (tc) =>
      tc.approval_status === 'Approved' &&
      !executedNames.has(tc.scenario.toLowerCase()) &&
      !executions.some((e) => e.test_name.toLowerCase().includes(tc.code.toLowerCase()))
  );
  if (untestedCritical.length > 0 && executions.length > 0) {
    risks.push({
      category: 'Untested Critical Scenarios',
      description: `${untestedCritical.length} approved High/Critical designed scenario(s) lack direct automated execution mapping.`,
      severity: 'Medium',
      businessImpact: 'Potential blind spots in business-critical edge cases.',
      evidence: untestedCritical.slice(0, 3).map((t) => `${t.code}: ${t.scenario}`).join('; '),
      recommendedAction: 'Map or add automated Playwright specs for unexecuted critical scenarios.',
    });
  }

  // 3. Repeated Failures Across Runs (Flaky / Persistent Failures)
  const repeatedFailures = db
    .prepare(`
      SELECT test_name, COUNT(*) as fail_count
      FROM test_executions
      WHERE status = 'failed'
      GROUP BY test_name
      HAVING fail_count >= 2
    `)
    .all();

  for (const rf of repeatedFailures) {
    risks.push({
      category: 'Repeated Failure Across Runs',
      description: `Test "${rf.test_name}" has failed ${rf.fail_count} times across recorded runs.`,
      severity: 'High',
      businessImpact: 'Indicates either an unresolved regression or chronic test instability.',
      evidence: `Observed ${rf.fail_count} failed executions in SQLite history.`,
      recommendedAction: 'Stabilize locator/test data or escalate persistent product defect.',
    });
  }

  // 4. Environment-Related Failures
  const envDefects = defects.filter(
    (d) => (d.reclassified_to || d.classification) === 'Environment Issue'
  );
  if (envDefects.length > 0) {
    risks.push({
      category: 'Environment Instability',
      description: `${envDefects.length} failure(s) classified as Environment Issue.`,
      severity: 'Medium',
      businessImpact: 'Target environment or container health may affect release verification.',
      evidence: envDefects.map((d) => `${d.id}: ${d.title}`).join('; '),
      recommendedAction: 'Verify target application container health, ports, and network stability.',
    });
  }

  // 5. Missing API or UI Coverage
  if (apiCount < minApiTests) {
    risks.push({
      category: 'Missing API Coverage',
      description: `Only ${apiCount} API tests executed (target minimum: ${minApiTests}).`,
      severity: apiCount === 0 ? 'High' : 'Medium',
      businessImpact: 'Insufficient REST contract, auth, and error-handling verification.',
      evidence: `Run ${runId} recorded ${apiCount} API test executions.`,
      recommendedAction: 'Execute the full Playwright API suite.',
    });
  }

  if (uiCount < minUiTests) {
    risks.push({
      category: 'Missing UI Coverage',
      description: `Only ${uiCount} UI E2E tests executed (target minimum: ${minUiTests}).`,
      severity: uiCount === 0 ? 'High' : 'Medium',
      businessImpact: 'Customer-facing browser workflows are not fully verified.',
      evidence: `Run ${runId} recorded ${uiCount} UI test executions.`,
      recommendedAction: 'Execute the full Playwright E2E UI suite.',
    });
  }

  return risks;
}
