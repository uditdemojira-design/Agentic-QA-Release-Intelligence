# Agentic QA Command Center – AI Powered Release Intelligence Platform

An enterprise-grade QA automation, AI agent orchestration, and release governance platform built for QA Leads and Engineering Teams.

## Architecture Overview
- **Frontend**: React 19, Vite, Tailwind CSS v4, Recharts, Lucide React (`client/`)
- **Backend & Orchestrator**: Node.js, Express.js, SQLite (`better-sqlite3`), Google Gemini API (`server/`)
- **Test Automation**: Playwright JavaScript (`APIRequestContext` + Chromium E2E Page Object Model) (`automation/`)
- **Target Application**: OWASP Juice Shop (configurable via `.env` or Settings UI)

## Prerequisites
- **Node.js** v20+ (`v20.17.0` verified)
- **npm** v10+
- **OWASP Juice Shop** running locally on `http://localhost:3000` (via Docker `docker run -d -p 3000:3000 bkimminich/juice-shop` or local Node.js build)
- *(Optional)* **Google Gemini API Key** (`GEMINI_API_KEY`) for live AI Test Design, Defect Triage, and Release Intelligence narratives. Without a key, the platform operates transparently with deterministic non-AI baselines and clearly displays AI unavailability.

## Installation
```bash
# 1. Install backend & Playwright dependencies
npm install

# 2. Install Playwright Chromium browser
npx playwright install chromium

# 3. Install frontend dependencies
npm --prefix client install

# 4. Build frontend production bundle
npm run build
```

## Configuration
Copy `.env.example` to `.env` and configure:
```env
PORT=4000
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.5-flash
TARGET_APP_URL=http://localhost:3000
TARGET_ENVIRONMENT=local-docker
PLAYWRIGHT_HEADLESS=true
PLAYWRIGHT_TIMEOUT_MS=30000
```
> **Security Note**: `GEMINI_API_KEY` is strictly server-side and never exposed to frontend code.

## Running the Application
```bash
# Start both backend (port 4000) and Vite frontend (port 5173)
npm run dev
```
Or serve the production build directly from Express on `http://localhost:4000`:
```bash
npm run build
npm run server
```

## Running Standalone Playwright Suites
```bash
# Execute 18 API tests against OWASP Juice Shop
npm run test:api

# Execute 10 UI E2E tests against OWASP Juice Shop
npm run test:ui
```

## End-to-End Demo Workflow
1. Open `http://localhost:5173` (or `http://localhost:4000`).
2. Verify **AUT Online** in the top bar (or test connectivity in **Settings**).
3. Go to **AI Workflow**, enter or customize the business requirement, and click **New Workflow Run**.
4. **Agent 1 (Test Design)**: Click **Execute Stage**, then review & approve the generated test suite (**Checkpoint 1**) in **Test Design Studio**.
5. **Agent 2 (API Testing)**: Run the 18 Playwright API tests and inspect live HTTP requests/responses in **API Testing**.
6. **Agent 3 (UI Automation)**: Run the 10 Playwright Chromium E2E tests and inspect reports/screenshots/traces in **UI Automation**.
7. **Agent 4 (Defect Triage)**: Run triage on any failures and review/reclassify/approve defects (**Checkpoint 2**) in **Defect Intelligence**.
8. **Agent 5 (Release Intelligence)**: Evaluate deterministic Release Gates + Release Risk Radar and record the final human sign-off (**Checkpoint 3**) in **Release Readiness**.
9. Execute a second run and compare both runs side-by-side in **Execution History**.

## Documentation
- [Product Specification](product.md)
- [UI/UX Design System](ui.md)
- [Engineering & Data Model](engineering.md)
- [Agent Architecture](docs/architecture.md)
- [Test Strategy](docs/test-strategy.md)
- [AI Evaluation & Trust Report](docs/ai-evaluation.md)
