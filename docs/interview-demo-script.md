# Interview Presentation & Demo Script (5-Minute Walkthrough)

## 1. 30-Second Elevator Pitch
> "I built the **Agentic QA Command Center** to solve a real QA Lead problem: uniting requirement analysis, automated API/UI testing, failure triage, and release governance into one auditable workflow. Instead of blindly trusting LLM output, it pairs **specialized AI agents** with **real Playwright execution**, **SQLite evidence**, **deterministic release gates**, and **3 mandatory Human-in-the-Loop checkpoints**."

## 2. Live 5-Minute Demo Flow
1. **Overview Dashboard**:
   - Point out the **Release Status Banner** (`GO` / `NO-GO` / `GO WITH RISKS`), deterministic **Confidence Score**, **Execution Overview**, **Workflow Progress** pipeline, **Execution Trends** comparing runs, and **Release Risk Radar**.
2. **AI Workflow (Orchestrator)**:
   - Enter a business requirement and click **New Workflow Run**.
   - Run **Agent 1 (Test Design)** → explain how it outputs structured Positive/Negative/Boundary cases with risk & edge-case analysis.
   - Show **Checkpoint 1** in **Test Design Studio** (filter, edit, approve suite before execution).
3. **Real Playwright Execution (Agents 2 & 3)**:
   - Run **API Testing** (18 Playwright `APIRequestContext` tests) and open the **Request/Response Inspector** drawer to show real HTTP payloads & timings.
   - Run **UI Automation** (10 Playwright Chromium E2E tests with Page Object Model, failure screenshots, traces, and Playwright HTML report).
4. **Defect Intelligence (Agent 4 + Checkpoint 2)**:
   - Show how failures are classified into `Product Bug`, `Test Automation Issue`, `Environment Issue`, or `Test Data Issue` (not everything is blindly marked a Product Bug), with confidence scores and **QA Lead Reclassify/Approve/Reject** controls.
5. **Release Readiness (Agent 5 + Checkpoint 3)**:
   - Show the **transparent score formula** (no black-box AI percentages), **Release Risk Matrix**, **Audit Trail**, and **Print/PDF + HTML exports**.
6. **Execution History**:
   - Use **Compare Two Runs** to show pass-rate and defect deltas between two releases.

## 3. Tough Interview Q&A Prep
- **Q: How do you prevent AI hallucinations from approving a bad release?**
  - **A:** The release score and `GO / NO-GO / GO WITH RISKS` verdict are computed by a **deterministic rule engine** (`server/services/releaseRules.js`) from actual SQLite execution and defect rows. AI only synthesizes the executive narrative, and **Checkpoint 3** requires explicit human sign-off.
- **Q: What happens if the AI API is down or no API key is configured?**
  - **A:** The platform never fakes AI results. It logs `status = 'Unavailable'` in `ai_evaluations`, shows the honest status in the UI, and supports clearly labeled deterministic non-AI baselines (`baseline-template` / `rule-based`).
- **Q: How do you prevent duplicate runs or lost evidence on partial failure?**
  - **A:** `server/services/orchestrator.js` maintains an in-memory stage lock (`activeRunLocks`) and persists every agent's output to SQLite immediately upon completion.
