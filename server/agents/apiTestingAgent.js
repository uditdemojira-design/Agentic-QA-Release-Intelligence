import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { config } from '../config.js';
import { getDb } from '../db/database.js';
import { registerRunProcess, unregisterRunProcess } from '../services/processRegistry.js';

/**
 * Agent 2: API Testing Agent
 * Inspects target application availability, runs the Playwright APIRequestContext suite,
 * and persists actual request/response evidence and pass/fail metrics into SQLite.
 *
 * @param {Object} params
 * @param {string} params.runId
 * @param {string} params.targetUrl
 */
export async function runApiTestingAgent({ runId, targetUrl }) {
  const db = getDb();
  const runArtifactsDir = path.join(config.artifactsDir, 'runs', runId, 'api');
  fs.mkdirSync(runArtifactsDir, { recursive: true });

  const resultsFile = path.join(runArtifactsDir, 'api-results.json');
  const playwrightJsonReport = path.join(runArtifactsDir, 'playwright-api-report.json');
  const liveFilePath = path.join(runArtifactsDir, 'api-live-status.json');
  if (fs.existsSync(liveFilePath)) {
    fs.unlinkSync(liveFilePath);
  }

  // Clear previous API executions for this run if re-executed
  db.prepare("DELETE FROM test_executions WHERE run_id = ? AND suite_type = 'api'").run(runId);

  const execResult = await executePlaywrightCommand({
    runId,
    args: [
      'node_modules/@playwright/test/cli.js',
      'test',
      'automation/api/juice-shop.api.spec.js',
      '--config=playwright.config.js',
    ],
    env: {
      ...process.env,
      TARGET_APP_URL: targetUrl,
      QA_RUN_ID: runId,
      QA_API_RESULTS_FILE: resultsFile,
      PLAYWRIGHT_JSON_OUTPUT_NAME: playwrightJsonReport,
      QA_API_LIVE_FILE: liveFilePath,
    },
  });

  // Read structured per-test evidence captured by our Playwright API suite
  let capturedTests = [];
  if (fs.existsSync(resultsFile)) {
    try {
      capturedTests = JSON.parse(fs.readFileSync(resultsFile, 'utf-8'));
    } catch {
      capturedTests = [];
    }
  }

  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT INTO test_executions (
      run_id, suite_type, test_name, category, endpoint, method, status,
      status_code, duration_ms, expected_result, actual_result, assertions,
      request_payload, response_payload, error_details, executed_at
    ) VALUES (?, 'api', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const t of capturedTests) {
      insert.run(
        runId,
        t.testName,
        t.category || 'API',
        t.endpoint || '',
        t.method || 'GET',
        t.status || 'failed',
        t.statusCode ?? null,
        t.durationMs ?? 0,
        t.expectedResult || '',
        t.actualResult || '',
        JSON.stringify(t.assertions || []),
        t.requestPayload ? JSON.stringify(t.requestPayload) : null,
        t.responsePayload ? JSON.stringify(t.responsePayload) : null,
        t.errorDetails || null,
        t.executedAt || now
      );
    }
  });
  tx();

  const passed = capturedTests.filter((t) => t.status === 'passed').length;
  const failed = capturedTests.filter((t) => t.status === 'failed').length;
  const skipped = capturedTests.filter((t) => t.status === 'skipped').length;

  return {
    total: capturedTests.length,
    passed,
    failed,
    skipped,
    exitCode: execResult.code,
    resultsFile,
    stdout: execResult.stdout,
    stderr: execResult.stderr,
  };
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
