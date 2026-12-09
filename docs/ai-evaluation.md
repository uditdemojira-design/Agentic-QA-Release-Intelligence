# AI Evaluation & Trust Report

## 1. AI vs Deterministic Boundaries
To maintain enterprise auditability and prevent hallucinated quality gates, the **Agentic QA Command Center** enforces a strict separation between **AI-assisted reasoning** and **deterministic verification**:

| Capability | Engine | Authoritative? |
| :--- | :--- | :--- |
| Requirement → Test Cases | Google Gemini (`Test Design Agent`) | Advisory until **Checkpoint 1** (QA Lead approval) |
| API Contract & Load Checks | Playwright `APIRequestContext` | **Yes** — 100% deterministic HTTP assertions |
| E2E Browser Workflows | Playwright Chromium + POM | **Yes** — 100% deterministic DOM & network assertions |
| Failure Classification | Google Gemini (`Defect Triage Agent`) | Advisory until **Checkpoint 2** (QA Lead approval/reclassification) |
| Release Confidence Score | Deterministic Rule Engine | **Yes** — Transparent formula (`server/services/releaseRules.js`) |
| Release Verdict (`GO`/`NO-GO`/`GO WITH RISKS`) | Deterministic Release Gate + QA Lead | **Yes** — Mandatory **Checkpoint 3** human sign-off |

## 2. Observed AI Strengths & Limitations
- **Strengths**:
  - Rapidly decomposes high-level business requirements into Positive, Negative, and Boundary test cases with preconditions and edge cases.
  - Summarizes multi-line Playwright stack traces and HTTP payloads into readable defect descriptions and suggested actions.
- **Limitations**:
  - **Duplicate or Over-Generic Scenarios**: Without target-app inspection, LLMs may generate redundant login/search cases or assume field names that differ from the actual AUT.
  - **False Product Bug Bias**: LLMs can misclassify environment timeouts or brittle locators as Product Bugs unless explicitly prompted and reviewed by a human QA Lead.
  - **Availability Dependency**: If `GEMINI_API_KEY` is missing, expired, or rate-limited, AI agents cannot run.

## 3. Honest AI Unavailability & Fallback Policy
- When `GEMINI_API_KEY` is not configured or the Gemini API call fails:
  - `ai_evaluations` records `status = 'Unavailable'` with the exact error message.
  - The UI clearly displays **"AI Key Not Set"** in the sidebar and Settings.
  - Non-AI deterministic baselines (`source = 'baseline-template'` for Test Design, `source = 'rule-based'` for Defect Triage) are explicitly labeled as non-AI and never presented as Gemini output.

## 4. Human-in-the-Loop Corrections Tracked
The database tracks:
- `test_cases.edited_by_human`: Number of AI-generated test cases modified by the QA Lead.
- `defects.reclassified_to`: Number of AI defect classifications overridden by the QA Lead.
- `approvals`: Full audit trail of reviewer decisions, timestamps, and comments across Checkpoints 1, 2, and 3.
- `ai_evaluations`: Model name, latency (ms), prompt tokens, and output tokens per agent invocation.
