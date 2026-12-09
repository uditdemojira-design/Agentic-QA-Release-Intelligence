# Engineering & Architecture Specification

## 1. System Architecture
The platform is structured into clear, decoupled layers:
- `client/`: React + Vite + Tailwind CSS + Recharts + Lucide React SPA.
- `server/`: Node.js + Express.js REST API, SQLite persistence (`better-sqlite3`), Workflow Orchestrator, and AI Agent layer.
- `server/agents/`: 5 specialized AI agents using `@google/genai` (or `@google/generative-ai`) with structured JSON schemas and honest availability checks.
- `automation/`: Playwright JavaScript test suites (`api/` using `APIRequestContext`, `ui/` using Page Object Model), custom JSON reporter, HTML reports, screenshots, and traces.
- `artifacts/`: Persisted JSON test designs, execution reports, screenshots, and downloadable HTML reports.

## 2. Database Schema (SQLite)
Core tables:
- `settings`: `key TEXT PRIMARY KEY, value TEXT, updated_at TEXT`
- `workflow_runs`: `id TEXT PRIMARY KEY, release_id TEXT, requirement TEXT, target_url TEXT, status TEXT, current_stage TEXT, started_at TEXT, completed_at TEXT, duration_ms INTEGER, ai_used INTEGER`
- `agent_logs`: `id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT, agent_name TEXT, status TEXT, message TEXT, details TEXT, created_at TEXT`
- `test_cases`: `id TEXT PRIMARY KEY, run_id TEXT, code TEXT, scenario TEXT, description TEXT, preconditions TEXT, steps TEXT, expected_result TEXT, test_type TEXT, priority TEXT, automation_feasibility TEXT, approval_status TEXT, source TEXT, created_at TEXT`
- `test_executions`: `id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT, suite_type TEXT, test_name TEXT, endpoint TEXT, method TEXT, status TEXT, status_code INTEGER, duration_ms INTEGER, expected_result TEXT, actual_result TEXT, assertions TEXT, request_payload TEXT, response_payload TEXT, error_details TEXT, screenshot_path TEXT, trace_path TEXT, executed_at TEXT`
- `defects`: `id TEXT PRIMARY KEY, run_id TEXT, title TEXT, description TEXT, reproduction_steps TEXT, expected_result TEXT, actual_result TEXT, severity TEXT, priority TEXT, classification TEXT, confidence_score REAL, suggested_action TEXT, evidence_ref TEXT, approval_status TEXT, reviewer_notes TEXT, reclassified_to TEXT, created_at TEXT`
- `approvals`: `id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT, checkpoint TEXT, ai_recommendation TEXT, human_decision TEXT, reviewer_name TEXT, comments TEXT, created_at TEXT`
- `release_decisions`: `id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT, verdict TEXT, confidence_score REAL, score_breakdown TEXT, blockers TEXT, risk_radar TEXT, reasoning TEXT, human_status TEXT, created_at TEXT`
- `ai_evaluations`: `id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT, agent_name TEXT, model TEXT, latency_ms INTEGER, prompt_tokens INTEGER, output_tokens INTEGER, status TEXT, notes TEXT, created_at TEXT`

## 3. Deterministic Release Gate & Confidence Score Rules
No arbitrary AI percentages are used for the release score:
1. **Base Score**: `100`
2. **Deductions**:
   - Each open/unapproved `Critical` defect: `-30`
   - Each open/unapproved `High` defect: `-15`
   - Each open/unapproved `Medium` defect: `-5`
   - Failed API test percentage impact: `- (failed_api / total_api) * 25`
   - Failed UI test percentage impact: `- (failed_ui / total_ui) * 25`
   - Missing coverage penalty (if API < 15 or UI < 10 executed): `-10`
3. **Clamped**: `Math.max(0, Math.min(100, Math.round(score)))`
4. **Deterministic Verdict Rules**:
   - `NO-GO`: Any unresolved Critical defect OR any critical business UI/API test failure OR unapproved High-severity product bug OR pass rate < 80%.
   - `GO WITH RISKS`: No blockers above, but open Medium/Low defects, flaky/automation issues, or pass rate between 80% and 99.9%.
   - `GO`: 0 open Critical/High defects, all critical tests passed, pass rate >= 95% (or 100% of required checks).

## 4. API Design
- `GET /api/health` – Server, SQLite, Gemini, and Target App connectivity status
- `GET /api/dashboard` – Aggregated metrics, trends, activity, risk radar from SQLite
- `GET /api/workflows` & `POST /api/workflows` – List/create workflow runs (prevents duplicate concurrent runs)
- `GET /api/workflows/:id` – Full run details, agent statuses, logs
- `POST /api/workflows/:id/design` – Run Test Design Agent
- `POST /api/workflows/:id/approve-design` – Checkpoint 1 approval
- `POST /api/workflows/:id/run-api` – Run API Testing Agent + Playwright API suite
- `POST /api/workflows/:id/run-ui` – Run UI Automation Agent + Playwright E2E suite
- `POST /api/workflows/:id/triage` – Run Defect Triage Agent on failed tests
- `POST /api/workflows/:id/evaluate-release` – Run Release Intelligence Agent
- `POST /api/workflows/:id/approve-release` – Checkpoint 3 final sign-off
- `GET/PUT/DELETE /api/test-cases/:id` – Manage test cases
- `GET/PUT /api/defects/:id` – Review, approve, reject, or reclassify defects (Checkpoint 2)
- `GET /api/runs/compare?runA=...&runB=...` – Compare two actual runs
- `GET /api/analytics` – Historical pass rate, defect trends, response times, stability
- `GET/PUT /api/settings` – Manage target URL, environment, browser config
- `GET /api/reports/:runId/:type` – Downloadable HTML/JSON reports
- `GET /api/artifacts/*` – Serve screenshots, traces, and Playwright HTML reports
