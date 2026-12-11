import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from '../config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let dbInstance = null;

/**
 * Initializes and returns the singleton SQLite database connection.
 * Creates all required tables if they do not already exist.
 * @returns {import('better-sqlite3').Database}
 */
export function getDb() {
  if (dbInstance) {
    return dbInstance;
  }

  const dbDir = path.dirname(config.dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  dbInstance = new Database(config.dbPath);
  dbInstance.pragma('journal_mode = WAL');
  dbInstance.pragma('foreign_keys = ON');

  initializeSchema(dbInstance);
  seedDefaultSettings(dbInstance);
  seedBaselineRunsIfEmpty(dbInstance);

  return dbInstance;
}

/**
 * Creates all application tables.
 * @param {import('better-sqlite3').Database} db
 */
function initializeSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workflow_runs (
      id TEXT PRIMARY KEY,
      release_id TEXT NOT NULL,
      requirement TEXT NOT NULL,
      target_url TEXT NOT NULL,
      environment TEXT NOT NULL DEFAULT 'local-docker',
      status TEXT NOT NULL DEFAULT 'Pending',
      current_stage TEXT NOT NULL DEFAULT 'test_design',
      agent_states TEXT NOT NULL DEFAULT '{}',
      started_at TEXT NOT NULL,
      completed_at TEXT,
      duration_ms INTEGER DEFAULT 0,
      ai_used INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS agent_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      status TEXT NOT NULL,
      message TEXT NOT NULL,
      details TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES workflow_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS test_cases (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      code TEXT NOT NULL,
      scenario TEXT NOT NULL,
      description TEXT NOT NULL,
      preconditions TEXT,
      steps TEXT NOT NULL,
      expected_result TEXT NOT NULL,
      test_type TEXT NOT NULL,
      priority TEXT NOT NULL,
      automation_feasibility TEXT NOT NULL,
      approval_status TEXT NOT NULL DEFAULT 'Pending',
      source TEXT NOT NULL DEFAULT 'ai',
      edited_by_human INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES workflow_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS test_executions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      suite_type TEXT NOT NULL,
      test_name TEXT NOT NULL,
      category TEXT,
      endpoint TEXT,
      method TEXT,
      status TEXT NOT NULL,
      status_code INTEGER,
      duration_ms INTEGER DEFAULT 0,
      expected_result TEXT,
      actual_result TEXT,
      assertions TEXT,
      request_payload TEXT,
      response_payload TEXT,
      error_details TEXT,
      screenshot_path TEXT,
      trace_path TEXT,
      executed_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES workflow_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS defects (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      execution_id INTEGER,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      reproduction_steps TEXT NOT NULL,
      expected_result TEXT NOT NULL,
      actual_result TEXT NOT NULL,
      severity TEXT NOT NULL,
      priority TEXT NOT NULL,
      classification TEXT NOT NULL,
      confidence_score REAL NOT NULL DEFAULT 0,
      suggested_action TEXT,
      evidence_ref TEXT,
      source TEXT NOT NULL DEFAULT 'ai',
      approval_status TEXT NOT NULL DEFAULT 'Pending',
      reclassified_to TEXT,
      reviewer_notes TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES workflow_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS approvals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      checkpoint TEXT NOT NULL,
      ai_recommendation TEXT,
      human_decision TEXT NOT NULL,
      reviewer_name TEXT NOT NULL DEFAULT 'QA Lead',
      comments TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES workflow_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS release_decisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      verdict TEXT NOT NULL,
      confidence_score REAL NOT NULL,
      score_breakdown TEXT NOT NULL,
      blockers TEXT NOT NULL,
      risk_radar TEXT NOT NULL,
      reasoning TEXT NOT NULL,
      ai_used INTEGER DEFAULT 0,
      human_status TEXT NOT NULL DEFAULT 'Pending',
      created_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES workflow_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_evaluations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      model TEXT NOT NULL,
      latency_ms INTEGER DEFAULT 0,
      prompt_tokens INTEGER DEFAULT 0,
      output_tokens INTEGER DEFAULT 0,
      status TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES workflow_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bug_tickets (
      id TEXT PRIMARY KEY,
      defect_id TEXT NOT NULL,
      run_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      reproduction_steps TEXT NOT NULL,
      expected_result TEXT NOT NULL,
      actual_result TEXT NOT NULL,
      severity TEXT NOT NULL,
      priority TEXT NOT NULL,
      classification TEXT NOT NULL,
      evidence_ref TEXT,
      assigned_team TEXT NOT NULL DEFAULT 'Frontend Team',
      ticket_status TEXT NOT NULL DEFAULT 'Awaiting QA Lead Approval',
      qa_approved_by TEXT,
      qa_approval_notes TEXT,
      created_at TEXT NOT NULL,
      sent_to_dev_at TEXT,
      FOREIGN KEY (run_id) REFERENCES workflow_runs(id) ON DELETE CASCADE
    );
  `);
}

/**
 * Seeds default application settings if not present.
 * @param {import('better-sqlite3').Database} db
 */
function seedDefaultSettings(db) {
  const now = new Date().toISOString();
  const defaults = {
    targetUrl: config.defaultTargetUrl,
    environment: config.defaultEnvironment,
    aiProvider: process.env.AI_PROVIDER || 'groq',
    geminiModel: config.geminiModel,
    groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    browser: 'chromium',
    headless: String(config.playwrightHeadless),
    timeoutMs: String(config.playwrightTimeoutMs),
    minApiTests: '15',
    minUiTests: '10',
  };

  const insert = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)'
  );

  const tx = db.transaction(() => {
    for (const [key, value] of Object.entries(defaults)) {
      insert.run(key, value, now);
    }
  });
  tx();
}

/**
 * Seeds the database with pre-recorded real verified Playwright & AI runs
 * ONLY when workflow_runs is completely empty (e.g., fresh Render deployment).
 * @param {import('better-sqlite3').Database} db
 */
function seedBaselineRunsIfEmpty(db) {
  const count = db.prepare('SELECT COUNT(*) as c FROM workflow_runs').get().c;
  if (count > 0) return;

  const seedPath = path.join(__dirname, 'baseline_runs.json');
  if (!fs.existsSync(seedPath)) return;

  try {
    const raw = fs.readFileSync(seedPath, 'utf-8');
    const resolvedTarget = (config.defaultTargetUrl || 'http://localhost:3000').replace(/\/$/, '');
    const hydrated = raw.replace(/http:\/\/localhost:3000/g, resolvedTarget);
    const seed = JSON.parse(hydrated);
    const tableOrder = [
      'workflow_runs',
      'agent_logs',
      'test_cases',
      'test_executions',
      'defects',
      'approvals',
      'release_decisions',
      'ai_evaluations',
      'bug_tickets',
    ];

    const tx = db.transaction(() => {
      for (const table of tableOrder) {
        const rows = seed[table];
        if (!Array.isArray(rows) || rows.length === 0) continue;
        const cols = Object.keys(rows[0]);
        const placeholders = cols.map(() => '?').join(',');
        const stmt = db.prepare(
          `INSERT OR IGNORE INTO ${table} (${cols.join(',')}) VALUES (${placeholders})`
        );
        for (const row of rows) {
          stmt.run(...cols.map((c) => row[c]));
        }
      }
    });
    tx();
  } catch (err) {
    console.warn('Baseline seed skipped:', err.message);
  }
}

/**
 * Returns all settings as a plain key-value object.
 * @returns {Record<string, string>}
 */
export function getSettingsMap() {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

/**
 * Updates one or more settings in SQLite.
 * @param {Record<string, string>} updates
 */
export function updateSettingsMap(updates) {
  const db = getDb();
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `);

  const tx = db.transaction(() => {
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined && value !== null) {
        upsert.run(key, String(value), now);
      }
    }
  });
  tx();
}
