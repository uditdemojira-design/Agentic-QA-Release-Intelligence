import { v4 as uuidv4 } from 'uuid';
import { callGeminiStructured } from '../services/geminiClient.js';
import { getDb } from '../db/database.js';

const SYSTEM_INSTRUCTION = `You are a Principal QA Architect (Test Design Agent).
Analyze the provided software requirement, business flow, and target application context (OWASP Juice Shop).
Generate comprehensive, actionable test cases covering Positive, Negative, and Boundary scenarios, plus identify business risks, missing requirements, and edge cases.
Return strictly valid JSON matching the requested schema.`;

/**
 * Generates structured test cases for a workflow run using Google Gemini.
 * If Gemini is unavailable, returns an honest status and optionally generates
 * a deterministic baseline suite clearly labeled as non-AI ('baseline-template').
 *
 * @param {Object} params
 * @param {string} params.runId
 * @param {string} params.requirement
 * @param {string} params.targetUrl
 * @param {boolean} [params.allowDeterministicBaseline=false]
 */
export async function runTestDesignAgent({
  runId,
  requirement,
  targetUrl,
  allowDeterministicBaseline = false,
}) {
  const db = getDb();
  const now = new Date().toISOString();

  const prompt = `
Target Application: OWASP Juice Shop (${targetUrl})
Business Requirement:
${requirement}

Produce a JSON object with:
{
  "businessRisks": ["string"],
  "missingRequirements": ["string"],
  "edgeCases": ["string"],
  "testCases": [
    {
      "code": "TC-001",
      "scenario": "short scenario title",
      "description": "detailed description",
      "preconditions": "required preconditions",
      "steps": ["step 1", "step 2"],
      "expectedResult": "clear expected outcome",
      "testType": "Positive | Negative | Boundary",
      "priority": "Critical | High | Medium | Low",
      "automationFeasibility": "API | UI | Both"
    }
  ]
}
Generate at least 12 high-value test cases covering Positive, Negative, and Boundary scenarios across registration, authentication, product search, basket, checkout, and API validation.
`;

  const aiResult = await callGeminiStructured({
    systemInstruction: SYSTEM_INSTRUCTION,
    prompt,
  });

  if (aiResult.ok && aiResult.data && Array.isArray(aiResult.data.testCases)) {
    const cases = aiResult.data.testCases;
    saveTestCases(db, runId, cases, 'ai', now);

    db.prepare(`
      INSERT INTO ai_evaluations (run_id, agent_name, model, latency_ms, prompt_tokens, output_tokens, status, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      runId,
      'Test Design Agent',
      aiResult.model,
      aiResult.latencyMs,
      aiResult.promptTokens,
      aiResult.outputTokens,
      'Success',
      `Generated ${cases.length} structured test cases via AI (${aiResult.model}).`,
      now
    );

    return {
      aiUsed: true,
      source: 'ai',
      model: aiResult.model,
      latencyMs: aiResult.latencyMs,
      testCasesCount: cases.length,
      analysis: {
        businessRisks: aiResult.data.businessRisks || [],
        missingRequirements: aiResult.data.missingRequirements || [],
        edgeCases: aiResult.data.edgeCases || [],
      },
    };
  }

  // Record honest AI unavailability
  db.prepare(`
    INSERT INTO ai_evaluations (run_id, agent_name, model, latency_ms, prompt_tokens, output_tokens, status, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    runId,
    'Test Design Agent',
    aiResult.model,
    aiResult.latencyMs,
    0,
    0,
    'Unavailable',
    aiResult.error || 'Gemini API unavailable',
    now
  );

  if (!allowDeterministicBaseline) {
    return {
      aiUsed: false,
      source: 'unavailable',
      error: aiResult.error,
      testCasesCount: 0,
      analysis: {
        businessRisks: [],
        missingRequirements: [],
        edgeCases: [],
      },
    };
  }

  // Deterministic baseline template (explicitly labeled non-AI)
  const baselineCases = getDeterministicBaselineTestCases();
  saveTestCases(db, runId, baselineCases, 'baseline-template', now);

  return {
    aiUsed: false,
    source: 'baseline-template',
    warning: aiResult.error,
    testCasesCount: baselineCases.length,
    analysis: {
      businessRisks: [
        'Authentication bypass or weak credential validation on login/registration.',
        'Basket quantity manipulation or negative price/quantity edge cases.',
        'Checkout failures if delivery address or payment selection is incomplete.',
      ],
      missingRequirements: [
        'Explicit password complexity error messages and rate-limiting thresholds.',
        'Maximum basket item quantity limits per order.',
      ],
      edgeCases: [
        'Empty search query vs SQL-like characters in search bar.',
        'Adding out-of-stock or zero-quantity items via API.',
      ],
    },
  };
}

function saveTestCases(db, runId, cases, source, now) {
  const insert = db.prepare(`
    INSERT INTO test_cases (
      id, run_id, code, scenario, description, preconditions, steps,
      expected_result, test_type, priority, automation_feasibility,
      approval_status, source, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    cases.forEach((tc, idx) => {
      const code = tc.code || `TC-${String(idx + 1).padStart(3, '0')}`;
      const stepsStr = Array.isArray(tc.steps) ? JSON.stringify(tc.steps) : String(tc.steps || '');
      insert.run(
        uuidv4(),
        runId,
        code,
        tc.scenario || 'Untitled Scenario',
        tc.description || '',
        tc.preconditions || 'Juice Shop running and accessible',
        stepsStr,
        tc.expectedResult || tc.expected_result || '',
        tc.testType || tc.test_type || 'Positive',
        tc.priority || 'Medium',
        tc.automationFeasibility || tc.automation_feasibility || 'Both',
        'Pending',
        source,
        now
      );
    });
  });
  tx();
}

function getDeterministicBaselineTestCases() {
  return [
    {
      code: 'TC-001',
      scenario: 'User Registration with Valid Credentials',
      description: 'Verify a new customer can register with a unique email, valid password, and security question.',
      preconditions: 'Unique email address not yet registered.',
      steps: ['Open registration page', 'Enter email, password, repeat password', 'Select security question and answer', 'Submit form'],
      expectedResult: 'User account is created and confirmation banner is displayed.',
      testType: 'Positive',
      priority: 'Critical',
      automationFeasibility: 'Both',
    },
    {
      code: 'TC-002',
      scenario: 'User Login with Valid Credentials',
      description: 'Verify a registered user can authenticate and receive a valid JWT session token.',
      preconditions: 'Registered user account exists.',
      steps: ['Navigate to Login page', 'Enter valid email and password', 'Click Log in'],
      expectedResult: 'User is authenticated and basket icon becomes accessible.',
      testType: 'Positive',
      priority: 'Critical',
      automationFeasibility: 'Both',
    },
    {
      code: 'TC-003',
      scenario: 'Invalid Login Rejection',
      description: 'Verify login fails with an error message when an incorrect password is provided.',
      preconditions: 'User is on Login page.',
      steps: ['Enter valid email', 'Enter wrong password', 'Click Log in'],
      expectedResult: 'HTTP 401 returned and Invalid email or password message displayed.',
      testType: 'Negative',
      priority: 'High',
      automationFeasibility: 'Both',
    },
    {
      code: 'TC-004',
      scenario: 'Product Catalog Search',
      description: 'Verify searching for an existing product returns matching items.',
      preconditions: 'Catalog contains Apple Juice.',
      steps: ['Click search icon', 'Type "Apple"', 'Press Enter'],
      expectedResult: 'Matching Apple products are displayed in the grid.',
      testType: 'Positive',
      priority: 'High',
      automationFeasibility: 'Both',
    },
    {
      code: 'TC-005',
      scenario: 'Product Details Modal Inspection',
      description: 'Verify clicking a product card opens its details modal with description and price.',
      preconditions: 'Products are loaded on catalog page.',
      steps: ['Click on a product card'],
      expectedResult: 'Dialog opens showing product title, description, price, and reviews.',
      testType: 'Positive',
      priority: 'Medium',
      automationFeasibility: 'UI',
    },
    {
      code: 'TC-006',
      scenario: 'Add Product to Shopping Basket',
      description: 'Verify an authenticated user can add a product to their shopping basket.',
      preconditions: 'User is logged in.',
      steps: ['Locate product on catalog', 'Click Add to Basket'],
      expectedResult: 'Basket badge increments and item is persisted via /api/BasketItems.',
      testType: 'Positive',
      priority: 'Critical',
      automationFeasibility: 'Both',
    },
    {
      code: 'TC-007',
      scenario: 'Update Basket Item Quantity',
      description: 'Verify user can increment product quantity inside the shopping basket.',
      preconditions: 'Basket contains at least 1 item.',
      steps: ['Open Your Basket', 'Click + button on item row'],
      expectedResult: 'Item quantity and total price update accurately.',
      testType: 'Positive',
      priority: 'High',
      automationFeasibility: 'Both',
    },
    {
      code: 'TC-008',
      scenario: 'Complete Checkout with Delivery & Payment',
      description: 'Verify end-to-end checkout from basket through address, delivery, payment, and order confirmation.',
      preconditions: 'Authenticated user with item in basket.',
      steps: ['Click Checkout', 'Add/select delivery address', 'Select delivery speed', 'Pay with wallet/card', 'Place order'],
      expectedResult: 'Order confirmation page displays order ID and confirmation message.',
      testType: 'Positive',
      priority: 'Critical',
      automationFeasibility: 'UI',
    },
    {
      code: 'TC-009',
      scenario: 'Unauthorized Basket Access Blocked',
      description: 'Verify unauthenticated requests to /rest/basket/:id or /api/BasketItems are rejected.',
      preconditions: 'No Authorization header.',
      steps: ['Send GET /rest/basket/1 without token'],
      expectedResult: 'API returns 401 Unauthorized.',
      testType: 'Negative',
      priority: 'Critical',
      automationFeasibility: 'API',
    },
    {
      code: 'TC-010',
      scenario: 'Empty Search Query Boundary',
      description: 'Verify searching with an empty string handles catalog listing gracefully without errors.',
      preconditions: 'User is on catalog page.',
      steps: ['Send GET /rest/products/search?q='],
      expectedResult: 'API returns 200 OK with product list.',
      testType: 'Boundary',
      priority: 'Low',
      automationFeasibility: 'API',
    },
    {
      code: 'TC-011',
      scenario: 'Duplicate Email Registration Rejected',
      description: 'Verify registering with an already-used email returns validation error.',
      preconditions: 'Email already exists.',
      steps: ['POST /api/Users with existing email'],
      expectedResult: 'API returns 400 Bad Request with email must be unique error.',
      testType: 'Negative',
      priority: 'High',
      automationFeasibility: 'API',
    },
    {
      code: 'TC-012',
      scenario: 'Invalid Quantity Boundary on Basket API',
      description: 'Verify adding negative or zero quantity to basket is validated.',
      preconditions: 'Authenticated user.',
      steps: ['POST /api/BasketItems with quantity: 0 or -1'],
      expectedResult: 'API rejects invalid quantity or enforces positive integer.',
      testType: 'Boundary',
      priority: 'Medium',
      automationFeasibility: 'API',
    },
  ];
}
