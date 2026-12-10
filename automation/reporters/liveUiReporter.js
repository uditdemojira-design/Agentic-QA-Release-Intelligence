import fs from 'fs';
import path from 'path';

/**
 * Lightweight Playwright reporter that writes per-test live status
 * (pending -> running -> passed/failed/skipped) to QA_UI_LIVE_FILE
 * so the UI Automation dashboard shows live test rows while running.
 */
class LiveUiReporter {
  constructor() {
    this.liveFile = process.env.QA_UI_LIVE_FILE || process.env.QA_API_LIVE_FILE || '';
    this.tests = new Map();
  }

  onBegin(_config, suite) {
    if (!this.liveFile) return;
    fs.mkdirSync(path.dirname(this.liveFile), { recursive: true });
    for (const test of suite.allTests()) {
      this.tests.set(test.id, {
        id: test.id,
        test_name: test.title,
        status: 'Pending',
        duration_ms: 0,
        actual_result: 'Queued in Chromium',
      });
    }
    this.flush();
  }

  onTestBegin(test) {
    if (!this.liveFile) return;
    const entry = this.tests.get(test.id);
    if (entry) {
      entry.status = 'Running';
      entry.actual_result = 'Executing in Chromium...';
      this.flush();
    }
  }

  onTestEnd(test, result) {
    if (!this.liveFile) return;
    const entry = this.tests.get(test.id);
    if (entry) {
      entry.status =
        result.status === 'passed'
          ? 'passed'
          : result.status === 'skipped'
          ? 'skipped'
          : 'failed';
      entry.duration_ms = result.duration || 0;
      entry.actual_result =
        entry.status === 'passed'
          ? 'Passed in Chromium browser'
          : result.error?.message || `Ended with status: ${result.status}`;
      this.flush();
    }
  }

  flush() {
    try {
      fs.writeFileSync(
        this.liveFile,
        JSON.stringify(Array.from(this.tests.values()), null, 2)
      );
    } catch {
      // ignore transient write errors
    }
  }
}

export default LiveUiReporter;
