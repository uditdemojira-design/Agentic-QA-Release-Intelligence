# UI/UX Design System & Screen Specifications

## 1. Design Philosophy
Inspired by modern DevOps observability platforms and enterprise SaaS command centers (dark navy surfaces, crisp 1px subtle borders, high-contrast typography, and purposeful semantic accents). Every chart, badge, and metric reflects real backend data.

## 2. Color Palette & Tokens
- **Canvas Background**: `#070B14` (Deep Midnight Navy)
- **Card / Panel Surface**: `#0D1322` with `1px solid rgba(148, 163, 184, 0.12)` border
- **Elevated / Hover Surface**: `#131C31`
- **Primary Text**: `#F1F5F9` (Slate 100)
- **Secondary Text**: `#94A3B8` (Slate 400)
- **Muted Text**: `#64748B` (Slate 500)
- **Accents**:
  - Primary Blue: `#3B82F6`
  - AI / Agent Purple: `#8B5CF6`
  - Telemetry Cyan: `#06B6D4`
  - Success Green: `#10B981`
  - Warning Amber: `#F59E0B`
  - Critical Red: `#EF4444`

## 3. Persistent Layout Shell
- **Left Sidebar (256px fixed on desktop, collapsible drawer on tablet/mobile)**:
  - Brand header: `Agentic QA` + `Release Intelligence` badge
  - Navigation items (10):
    1. Overview
    2. AI Workflow
    3. Test Design Studio
    4. API Testing
    5. UI Automation
    6. Defect Intelligence
    7. Release Readiness
    8. Execution History
    9. Analytics
    10. Settings
  - Bottom AI Status Card & QA Lead Profile indicator
- **Top Header Bar**:
  - Active page title & subtitle
  - Live backend/target health indicator
  - Active Workflow Run selector / Last Run timestamp
  - Quick notification/toast trigger & Gemini AI status pill

## 4. Screen Specifications
1. **Overview**:
   - **Release Status Banner**: Current release ID, `GO` / `NO-GO` / `GO WITH RISKS` badge, deterministic confidence score bar with tooltip/breakdown, execution duration, timestamp.
   - **4 Metric Cards**: Total Tests, Passed, Failed, Skipped (with pass % and API/UI counts).
   - **Charts Row**: Execution Overview Donut (Passed/Failed/Skipped), Suite Breakdown (API vs UI bars), Defects by Severity Donut.
   - **Workflow Progress Strip**: 5-stage horizontal pipeline showing each agent's real-time status (`Pending`, `Running`, `Awaiting Human Approval`, `Completed`, `Failed`).
   - **Bottom Grid**: Recent Test Runs, Execution Trends (Recharts grouped bar/area comparing runs), Release Recommendation Details, Recent Activity feed with evidence thumbnails, and **Release Risk Radar** panel.
2. **AI Workflow**:
   - Interactive workflow launcher: select/edit requirement, target URL, start orchestrator run, watch live agent logs, and act on the 3 HITL checkpoints directly or jump to dedicated review screens.
3. **Test Design Studio**:
   - Requirement editor, "Generate Test Cases" button (calls Gemini Test Design Agent), Positive/Negative/Boundary/Priority filters, editable test case table, inline edit/delete, Approve/Reject suite checkpoint, JSON/HTML export.
4. **API Testing**:
   - Run API Suite button, endpoint/method/status/duration table, assertion summary, expandable Request/Response Inspector drawer, failed test details, export report.
5. **UI Automation**:
   - Run E2E Suite button, live progress, browser metadata, pass/fail table, inline **Screenshot Viewer** modal/drawer, Playwright trace & HTML report links.
6. **Defect Intelligence**:
   - Severity & status filters, defect table with AI classification & confidence score, **Defect Details Drawer** showing reproduction steps, expected/actual, failure evidence, and QA Lead Approve / Reclassify / Reject controls.
7. **Release Readiness**:
   - Deterministic Release Score with transparent formula breakdown, Go/No-Go verdict, Blocker list, Release Risk Matrix, Coverage & Defect summary, AI reasoning narrative, and Checkpoint 3 Human Sign-off form.
8. **Execution History**:
   - Run list with ID, timestamps, duration, pass/fail/skip, defect count, verdict, plus **Compare Two Runs** selector and side-by-side delta view.
9. **Analytics**:
   - Recharts visualizations from real SQLite history: historical pass rate, defect trends, test stability/flakiness, API response time, execution duration, coverage breakdown.
10. **Settings**:
    - Gemini API status & model selection (key managed via `.env` / server-side config, never exposed to frontend), target application base URL (e.g., `http://localhost:3000`), environment selector, Playwright browser/headless/timeout config, and connectivity test button.
