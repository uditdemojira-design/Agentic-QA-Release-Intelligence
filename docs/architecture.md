# Agentic QA Architecture

## 1. End-to-End Orchestration Workflow

```mermaid
flowchart TD
    U["QA Lead Enters Requirement"] --> O["Central Workflow Orchestrator"]
    O --> A1["Agent 1: Test Design Agent (Gemini)"]
    A1 --> CP1{"Checkpoint 1: QA Lead Approves Test Suite"}
    CP1 -- Rejected --> A1
    CP1 -- Approved --> A2["Agent 2: API Testing Agent (Playwright APIRequestContext)"]
    CP1 -- Approved --> A3["Agent 3: UI Automation Agent (Playwright Browser)"]
    A2 --> DB[(SQLite + Artifacts)]
    A3 --> DB
    DB --> A4["Agent 4: Defect Triage Agent (Gemini)"]
    A4 --> CP2{"Checkpoint 2: QA Lead Reviews Defects"}
    CP2 -- Reclassify / Approve --> A5["Agent 5: Release Intelligence Agent (Rules + Gemini)"]
    A5 --> CP3{"Checkpoint 3: QA Lead Final Release Sign-off"}
    CP3 -- GO / NO-GO / GO WITH RISKS --> R["Reports & Dashboard Updated"]
```

## 2. Agent Specifications

| Agent | Inputs | Outputs | Human Checkpoint |
| :--- | :--- | :--- | :--- |
| **Test Design Agent** | Business requirement, flow, app info | Structured test cases (Positive, Negative, Boundary), risks, edge cases | Checkpoint 1: Approve/Edit/Reject suite |
| **API Testing Agent** | Approved scenarios, target base URL, inspected API contracts | 15+ executed Playwright API tests, request/response payloads, timings | None (automated execution) |
| **UI Automation Agent** | Approved scenarios, target base URL | 10+ executed Playwright E2E tests, screenshots on failure, traces, HTML report | None (automated execution) |
| **Defect Triage Agent** | Failed API & UI test records, screenshots, API payloads | Structured defects classified as Product Bug / Automation / Environment / Test Data | Checkpoint 2: Approve/Reclassify/Reject |
| **Release Intelligence Agent** | API & UI results, approved/open defects, coverage gaps | Deterministic score, Release Risk Radar, GO / NO-GO / GO WITH RISKS + reasoning | Checkpoint 3: Final Release Decision |

## 3. Honest AI & Resilience Guarantees
- **No Fake Results**: If Gemini API key is missing or unreachable, the UI explicitly displays an **AI Unavailable** state. Deterministic Playwright execution, rule-based Release Risk Radar, and deterministic release gates still operate transparently without claiming AI authorship.
- **Duplicate Run Protection**: The Orchestrator rejects concurrent runs for the same active workflow or locks execution per stage.
- **Partial Failure Resilience**: Every agent persists its outputs to SQLite immediately upon completion; if a downstream agent fails, prior test execution evidence is preserved.
