import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const targetUrl = (process.env.TARGET_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
const resultsFile = process.env.QA_API_RESULTS_FILE;

const recordedResults = [];

function recordResult(entry) {
  recordedResults.push({
    ...entry,
    executedAt: new Date().toISOString(),
  });
  if (resultsFile) {
    fs.mkdirSync(path.dirname(resultsFile), { recursive: true });
    fs.writeFileSync(resultsFile, JSON.stringify(recordedResults, null, 2));
  }
}

async function safeJson(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { rawBody: text.slice(0, 300), parseError: `Non-JSON HTTP ${res.status()} response` };
  }
}

test.describe('OWASP Juice Shop API Contract & Functional Suite', () => {
  const uniqueEmail = `qa_api_${Date.now()}@juice-test.local`;
  const password = 'QaPassword123!';
  let authToken = '';
  let basketId = 1;
  let basketItemId = null;

  test.afterAll(() => {
    if (resultsFile) {
      fs.mkdirSync(path.dirname(resultsFile), { recursive: true });
      fs.writeFileSync(resultsFile, JSON.stringify(recordedResults, null, 2));
    }
  });

  async function runAndRecord({ testName, category, method, endpoint, expectedResult, fn }) {
    const started = Date.now();
    let statusCode = null;
    let requestPayload = null;
    let responsePayload = null;
    let errorDetails = null;
    let status = 'passed';
    const assertions = [];

    try {
      const outcome = await fn({
        setMeta: (meta) => {
          statusCode = meta.statusCode ?? statusCode;
          requestPayload = meta.requestPayload ?? requestPayload;
          responsePayload = meta.responsePayload ?? responsePayload;
        },
        addAssertion: (a) => assertions.push(a),
      });
      if (outcome) {
        statusCode = outcome.statusCode ?? statusCode;
      }
    } catch (err) {
      status = 'failed';
      errorDetails = err instanceof Error ? err.message : String(err);
      throw err;
    } finally {
      recordResult({
        testName,
        category,
        method,
        endpoint,
        status,
        statusCode,
        durationMs: Date.now() - started,
        expectedResult,
        actualResult:
          status === 'passed'
            ? `HTTP ${statusCode} — ${assertions.join('; ') || 'All assertions passed'}`
            : errorDetails,
        assertions,
        requestPayload,
        responsePayload,
        errorDetails,
      });
    }
  }

  test('01. GET /rest/admin/application-version returns version', async ({ request }) => {
    await runAndRecord({
      testName: 'Application Version Health Check',
      category: 'Health',
      method: 'GET',
      endpoint: '/rest/admin/application-version',
      expectedResult: 'HTTP 200 with non-empty version string',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.get(`${targetUrl}/rest/admin/application-version`);
        const body = await safeJson(res);
        setMeta({ statusCode: res.status(), responsePayload: body });
        expect(res.status()).toBe(200);
        expect(typeof body.version).toBe('string');
        addAssertion('status === 200');
        addAssertion(`version === ${body.version}`);
      },
    });
  });

  test('02. GET /rest/admin/application-configuration returns config', async ({ request }) => {
    await runAndRecord({
      testName: 'Application Configuration Schema',
      category: 'Config',
      method: 'GET',
      endpoint: '/rest/admin/application-configuration',
      expectedResult: 'HTTP 200 with config.application object',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.get(`${targetUrl}/rest/admin/application-configuration`);
        const body = await safeJson(res);
        setMeta({ statusCode: res.status(), responsePayload: { keys: Object.keys(body.config || {}) } });
        expect(res.status()).toBe(200);
        expect(body.config).toBeDefined();
        addAssertion('status === 200');
        addAssertion('config object present');
      },
    });
  });

  test('03. GET /api/SecurityQuestions returns question list', async ({ request }) => {
    await runAndRecord({
      testName: 'Security Questions Catalog',
      category: 'Catalog',
      method: 'GET',
      endpoint: '/api/SecurityQuestions',
      expectedResult: 'HTTP 200 with array of security questions',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.get(`${targetUrl}/api/SecurityQuestions`);
        const body = await safeJson(res);
        setMeta({ statusCode: res.status(), responsePayload: { count: body.data?.length } });
        expect(res.status()).toBe(200);
        expect(Array.isArray(body.data)).toBe(true);
        expect(body.data.length).toBeGreaterThan(0);
        addAssertion(`returned ${body.data.length} security questions`);
      },
    });
  });

  test('04. GET /rest/products/search?q= returns full product list', async ({ request }) => {
    await runAndRecord({
      testName: 'Product Catalog Full Listing',
      category: 'Products',
      method: 'GET',
      endpoint: '/rest/products/search?q=',
      expectedResult: 'HTTP 200 with non-empty data array',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.get(`${targetUrl}/rest/products/search?q=`);
        const body = await safeJson(res);
        setMeta({ statusCode: res.status(), responsePayload: { count: body.data?.length } });
        expect(res.status()).toBe(200);
        expect(body.data.length).toBeGreaterThan(10);
        addAssertion(`returned ${body.data.length} products`);
      },
    });
  });

  test('05. GET /rest/products/search?q=Apple filters matching products', async ({ request }) => {
    await runAndRecord({
      testName: 'Product Search Filter (Apple)',
      category: 'Products',
      method: 'GET',
      endpoint: '/rest/products/search?q=Apple',
      expectedResult: 'HTTP 200 with Apple products in data array',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.get(`${targetUrl}/rest/products/search?q=Apple`);
        const body = await safeJson(res);
        setMeta({ statusCode: res.status(), responsePayload: body.data.slice(0, 2) });
        expect(res.status()).toBe(200);
        expect(body.data.some((p) => p.name.toLowerCase().includes('apple'))).toBe(true);
        addAssertion('Apple product found in results');
      },
    });
  });

  test('06. GET /rest/products/search?q=nonexistent_xyz returns empty array', async ({ request }) => {
    await runAndRecord({
      testName: 'Product Search Empty Match Boundary',
      category: 'Products',
      method: 'GET',
      endpoint: '/rest/products/search?q=nonexistent_xyz_999',
      expectedResult: 'HTTP 200 with empty data array',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.get(`${targetUrl}/rest/products/search?q=nonexistent_xyz_999`);
        const body = await safeJson(res);
        setMeta({ statusCode: res.status(), responsePayload: body });
        expect(res.status()).toBe(200);
        expect(body.data.length).toBe(0);
        addAssertion('data.length === 0');
      },
    });
  });

  test('07. GET /api/Products/1 returns Apple Juice details', async ({ request }) => {
    await runAndRecord({
      testName: 'Single Product Details Schema',
      category: 'Products',
      method: 'GET',
      endpoint: '/api/Products/1',
      expectedResult: 'HTTP 200 with id, name, price fields',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.get(`${targetUrl}/api/Products/1`);
        const body = await safeJson(res);
        setMeta({ statusCode: res.status(), responsePayload: body.data });
        expect(res.status()).toBe(200);
        expect(body.data.id).toBe(1);
        expect(typeof body.data.price).toBe('number');
        addAssertion('id === 1 & price is number');
      },
    });
  });

  test('08. GET /api/Challenges returns challenge metadata', async ({ request }) => {
    await runAndRecord({
      testName: 'Challenges Endpoint Availability',
      category: 'System',
      method: 'GET',
      endpoint: '/api/Challenges',
      expectedResult: 'HTTP 200 with challenges array',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.get(`${targetUrl}/api/Challenges`);
        const body = await safeJson(res);
        setMeta({ statusCode: res.status(), responsePayload: { count: body.data?.length } });
        expect(res.status()).toBe(200);
        expect(Array.isArray(body.data)).toBe(true);
        addAssertion(`returned ${body.data.length} challenges`);
      },
    });
  });

  test('09. POST /api/Users registers a new user', async ({ request }) => {
    await runAndRecord({
      testName: 'User Registration (Valid)',
      category: 'Auth',
      method: 'POST',
      endpoint: '/api/Users',
      expectedResult: 'HTTP 201 creating new user record',
      fn: async ({ setMeta, addAssertion }) => {
        const payload = {
          email: uniqueEmail,
          password,
          passwordRepeat: password,
          securityQuestion: { id: 1, question: 'Your eldest siblings middle name?' },
          securityAnswer: 'QA',
        };
        const res = await request.post(`${targetUrl}/api/Users`, { data: payload });
        const body = await safeJson(res);
        setMeta({
          statusCode: res.status(),
          requestPayload: { email: uniqueEmail, password: '***' },
          responsePayload: { status: body.status, id: body.data?.id },
        });
        expect(res.status()).toBe(201);
        expect(body.data.email).toBe(uniqueEmail);
        addAssertion('status === 201 & email matches');
      },
    });
  });

  test('10. POST /api/Users rejects duplicate email', async ({ request }) => {
    await runAndRecord({
      testName: 'Duplicate Email Registration Rejected',
      category: 'Auth',
      method: 'POST',
      endpoint: '/api/Users',
      expectedResult: 'HTTP 400 validation error for existing email',
      fn: async ({ setMeta, addAssertion }) => {
        const payload = {
          email: uniqueEmail,
          password,
          passwordRepeat: password,
          securityQuestion: { id: 1 },
          securityAnswer: 'QA',
        };
        const res = await request.post(`${targetUrl}/api/Users`, { data: payload });
        const body = await safeJson(res);
        setMeta({
          statusCode: res.status(),
          requestPayload: { email: uniqueEmail },
          responsePayload: body,
        });
        expect(res.status()).toBe(400);
        addAssertion('status === 400 duplicate rejected');
      },
    });
  });

  test('11. POST /rest/user/login authenticates valid user', async ({ request }) => {
    await runAndRecord({
      testName: 'User Login (Valid Credentials)',
      category: 'Auth',
      method: 'POST',
      endpoint: '/rest/user/login',
      expectedResult: 'HTTP 200 with authentication.token and bid',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.post(`${targetUrl}/rest/user/login`, {
          data: { email: uniqueEmail, password },
        });
        const body = await safeJson(res);
        setMeta({
          statusCode: res.status(),
          requestPayload: { email: uniqueEmail, password: '***' },
          responsePayload: { bid: body.authentication?.bid, umail: body.authentication?.umail },
        });
        expect(res.status()).toBe(200);
        expect(body.authentication?.token).toBeTruthy();
        authToken = body.authentication.token;
        basketId = body.authentication.bid;
        addAssertion('JWT token & basketId issued');
      },
    });
  });

  test('12. POST /rest/user/login rejects invalid password', async ({ request }) => {
    await runAndRecord({
      testName: 'Invalid Login Rejected (401)',
      category: 'Auth',
      method: 'POST',
      endpoint: '/rest/user/login',
      expectedResult: 'HTTP 401 Unauthorized',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.post(`${targetUrl}/rest/user/login`, {
          data: { email: uniqueEmail, password: 'WrongPassword!' },
        });
        const text = await res.text();
        setMeta({
          statusCode: res.status(),
          requestPayload: { email: uniqueEmail, password: '***' },
          responsePayload: text,
        });
        expect(res.status()).toBe(401);
        addAssertion('status === 401');
      },
    });
  });

  test('13. GET /rest/user/whoami returns current user when authenticated', async ({ request }) => {
    await runAndRecord({
      testName: 'Session WhoAmI Check',
      category: 'Auth',
      method: 'GET',
      endpoint: '/rest/user/whoami',
      expectedResult: 'HTTP 200 with authenticated user email',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.get(`${targetUrl}/rest/user/whoami`, {
          headers: {
            Authorization: `Bearer ${authToken}`,
            Cookie: `token=${authToken}`,
          },
        });
        const body = await safeJson(res);
        setMeta({ statusCode: res.status(), responsePayload: body });
        expect(res.status()).toBe(200);
        expect(body.user).toBeDefined();
        addAssertion('status === 200 & user object returned');
      },
    });
  });

  test('14. GET /rest/basket/1 rejects unauthenticated request', async ({ request }) => {
    await runAndRecord({
      testName: 'Unauthorized Basket Access Blocked',
      category: 'Security',
      method: 'GET',
      endpoint: '/rest/basket/1',
      expectedResult: 'HTTP 401 Unauthorized without Bearer token',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.get(`${targetUrl}/rest/basket/1`);
        setMeta({ statusCode: res.status(), responsePayload: await res.text() });
        expect(res.status()).toBe(401);
        addAssertion('status === 401');
      },
    });
  });

  test('15. GET /rest/basket/:id returns authenticated user basket', async ({ request }) => {
    await runAndRecord({
      testName: 'Authenticated Basket Retrieval',
      category: 'Basket',
      method: 'GET',
      endpoint: `/rest/basket/${basketId}`,
      expectedResult: 'HTTP 200 with basket object and Products array',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.get(`${targetUrl}/rest/basket/${basketId}`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const body = await safeJson(res);
        setMeta({ statusCode: res.status(), responsePayload: body.data });
        expect(res.status()).toBe(200);
        expect(body.data?.id).toBe(basketId);
        addAssertion('basket id verified');
      },
    });
  });

  test('16. POST /api/BasketItems adds item to basket', async ({ request }) => {
    await runAndRecord({
      testName: 'Add Item to Basket via API',
      category: 'Basket',
      method: 'POST',
      endpoint: '/api/BasketItems',
      expectedResult: 'HTTP 200 creating BasketItem record',
      fn: async ({ setMeta, addAssertion }) => {
        const payload = { ProductId: 1, BasketId: String(basketId), quantity: 1 };
        const res = await request.post(`${targetUrl}/api/BasketItems`, {
          headers: { Authorization: `Bearer ${authToken}` },
          data: payload,
        });
        const body = await safeJson(res);
        setMeta({
          statusCode: res.status(),
          requestPayload: payload,
          responsePayload: body.data,
        });
        expect(res.status()).toBe(200);
        basketItemId = body.data.id;
        expect(basketItemId).toBeTruthy();
        addAssertion(`created BasketItem id=${basketItemId}`);
      },
    });
  });

  test('17. PUT /api/BasketItems/:id updates item quantity', async ({ request }) => {
    await runAndRecord({
      testName: 'Update Basket Item Quantity via API',
      category: 'Basket',
      method: 'PUT',
      endpoint: `/api/BasketItems/${basketItemId}`,
      expectedResult: 'HTTP 200 updating quantity to 3',
      fn: async ({ setMeta, addAssertion }) => {
        const payload = { quantity: 3 };
        const res = await request.put(`${targetUrl}/api/BasketItems/${basketItemId}`, {
          headers: { Authorization: `Bearer ${authToken}` },
          data: payload,
        });
        const body = await safeJson(res);
        setMeta({
          statusCode: res.status(),
          requestPayload: payload,
          responsePayload: body.data,
        });
        expect(res.status()).toBe(200);
        expect(body.data.quantity).toBe(3);
        addAssertion('quantity updated to 3');
      },
    });
  });

  test('18. DELETE /api/BasketItems/:id removes item from basket', async ({ request }) => {
    await runAndRecord({
      testName: 'Delete Basket Item via API',
      category: 'Basket',
      method: 'DELETE',
      endpoint: `/api/BasketItems/${basketItemId}`,
      expectedResult: 'HTTP 200 removing BasketItem',
      fn: async ({ setMeta, addAssertion }) => {
        const res = await request.delete(`${targetUrl}/api/BasketItems/${basketItemId}`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const body = await safeJson(res);
        setMeta({ statusCode: res.status(), responsePayload: body });
        expect(res.status()).toBe(200);
        addAssertion('BasketItem deleted');
      },
    });
  });
});
