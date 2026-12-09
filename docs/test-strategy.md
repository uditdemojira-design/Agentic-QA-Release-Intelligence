# Test Strategy – OWASP Juice Shop

## 1. Application Under Test (AUT)
- **Target**: OWASP Juice Shop (local Docker container `bkimminich/juice-shop` on `http://localhost:3000`, configurable via Settings).
- **Core Business Flows**:
  - User Registration & Authentication (Login, Invalid Login, WhoAmI/Session)
  - Product Catalog Search & Product Details
  - Shopping Basket Management (Add item, Update quantity, Remove item)
  - Checkout Flow (Address selection, Delivery method, Payment/Wallet, Order confirmation)
  - Feedback / Security & Input Validation boundaries

## 2. Scope
- **In Scope**:
  - REST API contract, schema, auth, validation, and error-handling tests via Playwright `APIRequestContext` (minimum 15 tests).
  - End-to-End browser UI tests via Playwright Test Runner using Page Object Model (minimum 10 tests).
  - Real failure capture (screenshots, traces, API payloads) and Defect Triage.
  - Deterministic Release Readiness evaluation.
- **Out of Scope**:
  - Uncontrolled load testing against public demo instances.
  - Penetration testing / automated exploit fuzzing.

## 3. Test Approach & Data
- **API Inspection First**: Endpoints are verified against the running Juice Shop instance (`/rest/products/search`, `/rest/user/login`, `/api/Users`, `/api/BasketItems`, `/api/Challenges`, `/rest/admin/application-version`, etc.) before assertions are finalized.
- **Test Data**: Ephemeral unique user accounts generated per run (`qa_user_<timestamp>@juice-test.local`) to avoid state pollution across runs, plus verified catalog items.

## 4. Risks & Mitigations
- **Juice Shop Container Cold Start**: Health check polls `/rest/admin/application-version` before running suites.
- **UI Welcome Banner / Cookie Consent**: Page Object `BasePage` dismisses the Juice Shop welcome modal and cookie banner cleanly.
- **Flakiness**: Explicit Playwright locators (`getByRole`, `getByLabel`, `data-test`/CSS) with auto-waiting, never arbitrary `waitForTimeout` sleeps where avoidable.

## 5. Entry & Exit Criteria
- **Entry**: Target AUT reachable (`200 OK` on health check); Test Design suite approved by QA Lead (Checkpoint 1).
- **Exit**: Minimum 15 API tests and 10 UI tests executed; all failures triaged and reviewed (Checkpoint 2); Release Readiness evaluated and signed off by QA Lead (Checkpoint 3).
