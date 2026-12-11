import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { config } from '../config.js';
import { getDb, getSettingsMap } from '../db/database.js';
import { registerRunProcess, unregisterRunProcess } from '../services/processRegistry.js';

/**
 * Agent 3: UI Automation Agent
 * Executes Playwright E2E browser tests using Page Object Model,
 * captures failure screenshots, traces, and HTML reports, and saves real results in SQLite.
 *
 * @param {Object} params
 * @param {string} params.runId
 * @param {string} params.targetUrl
 */
export async function runUiAutomationAgent({ runId, targetUrl }) {
  const db = getDb();
  const settings = getSettingsMap();
  const runUiDir = path.join(config.artifactsDir, 'runs', runId, 'ui');
  const htmlReportDir = path.join(runUiDir, 'html-report');
  const testResultsDir = path.join(runUiDir, 'test-results');
  const jsonReportPath = path.join(runUiDir, 'ui-playwright-report.json');
  const liveFilePath = path.join(runUiDir, 'ui-live-status.json');

  fs.mkdirSync(runUiDir, { recursive: true });
  fs.mkdirSync(htmlReportDir, { recursive: true });
  fs.mkdirSync(testResultsDir, { recursive: true });
  if (fs.existsSync(liveFilePath)) {
    fs.unlinkSync(liveFilePath);
  }

  db.prepare("DELETE FROM test_executions WHERE run_id = ? AND suite_type = 'ui'").run(runId);

  const relTestResultsDir = path
    .relative(config.rootDir, testResultsDir)
    .replace(/\\/g, '/');

  const execResult = await executePlaywrightCommand({
    runId,
    args: [
      'node_modules/@playwright/test/cli.js',
      'test',
      'automation/ui/juice-shop.ui.spec.js',
      '--config=playwright.config.js',
      `--output=${relTestResultsDir}`,
    ],
    env: {
      ...process.env,
      TARGET_APP_URL: targetUrl,
      QA_RUN_ID: runId,
      PLAYWRIGHT_HEADLESS: settings.headless || 'true',
      PLAYWRIGHT_TIMEOUT_MS: settings.timeoutMs || '30000',
      PLAYWRIGHT_HTML_OUTPUT_DIR: htmlReportDir,
      PLAYWRIGHT_JSON_OUTPUT_NAME: jsonReportPath,
      QA_UI_LIVE_FILE: liveFilePath,
    },
  });

  const parsedTests = parsePlaywrightJsonReport(jsonReportPath, runId);
  const now = new Date().toISOString();

  const insert = db.prepare(`
    INSERT INTO test_executions (
      run_id, suite_type, test_name, category, status, duration_ms,
      expected_result, actual_result, error_details, screenshot_path, trace_path, executed_at
    ) VALUES (?, 'ui', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const t of parsedTests) {
      insert.run(
        runId,
        t.testName,
        'E2E UI',
        t.status,
        t.durationMs,
        t.expectedResult,
        t.actualResult,
        t.errorDetails,
        t.screenshotPath,
        t.tracePath,
        now
      );
    }
  });
  tx();

  const passed = parsedTests.filter((t) => t.status === 'passed').length;
  const failed = parsedTests.filter((t) => t.status === 'failed').length;
  const skipped = parsedTests.filter((t) => t.status === 'skipped').length;

  return {
    total: parsedTests.length,
    passed,
    failed,
    skipped,
    exitCode: execResult.code,
    htmlReportUrl: `/api/artifacts/runs/${runId}/ui/html-report/index.html`,
    stdout: execResult.stdout,
    stderr: execResult.stderr,
  };
}

/**
 * Recursively parses Playwright's JSON reporter output to extract test results,
 * error details, screenshot paths, and trace paths.
 */
function parsePlaywrightJsonReport(jsonReportPath) {
  if (!fs.existsSync(jsonReportPath)) {
    return [];
  }

  let report;
  try {
    report = JSON.parse(fs.readFileSync(jsonReportPath, 'utf-8'));
  } catch {
    return [];
  }

  const tests = [];
  function walkSuite(suite) {
    if (Array.isArray(suite.specs)) {
      for (const spec of suite.specs) {
        for (const t of spec.tests || []) {
          const lastResult = t.results?.[t.results.length - 1];
          const rawStatus = lastResult?.status || 'failed';
          const status =
            rawStatus === 'passed' ? 'passed' : rawStatus === 'skipped' ? 'skipped' : 'failed';

          let screenshotPath = null;
          let tracePath = null;
          for (const att of lastResult?.attachments || []) {
            if (att.name === 'screenshot' && att.path) {
              screenshotPath = toArtifactRelativeUrl(att.path);
            }
            if (att.name === 'trace' && att.path) {
              tracePath = toArtifactRelativeUrl(att.path);
            }
          }

          const errorMsg = lastResult?.errors?.map((e) => e.message).join('\n') || null;
          tests.push({
            testName: spec.title,
            status,
            durationMs: lastResult?.duration || 0,
            expectedResult: `E2E scenario "${spec.title}" completes without assertion errors`,
            actualResult:
              status === 'passed'
                ? 'Passed in Chromium browser'
                : errorMsg || `Ended with status: ${rawStatus}`,
            errorDetails: errorMsg,
            screenshotPath,
            tracePath,
          });
        }
      }
    }
    if (Array.isArray(suite.suites)) {
      for (const child of suite.suites) {
        walkSuite(child);
      }
    }
  }

  for (const rootSuite of report.suites || []) {
    walkSuite(rootSuite);
  }
  return tests;
}

function toArtifactRelativeUrl(absPath) {
  const normalizedArtifacts = path.resolve(config.artifactsDir);
  const normalizedTarget = path.resolve(absPath);
  if (normalizedTarget.startsWith(normalizedArtifacts)) {
    const rel = path.relative(normalizedArtifacts, normalizedTarget).replace(/\\/g, '/');
    return `/api/artifacts/${rel}`;
  }
  return null;
}

function executePlaywrightCommand({ runId, args, env }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd: config.rootDir,
      env,
      shell: false,
    });
    if (runId) registerRunProcess(runId, child);

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('close', (code) => {
      if (runId) unregisterRunProcess(runId);
      resolve({ code, stdout, stderr });
    });
  });
}
