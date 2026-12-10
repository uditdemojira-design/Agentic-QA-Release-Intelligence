const isLocalBrowser =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

export const BACKEND_URL =
  import.meta.env.VITE_API_URL ?? (isLocalBrowser ? 'http://localhost:4000' : '');
const API_BASE = `${BACKEND_URL}/api`;

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export const api = {
  getHealth: () => request('/health'),
  getDashboard: (runId) => request(`/dashboard${runId ? `?runId=${encodeURIComponent(runId)}` : ''}`),
  getWorkflows: () => request('/workflows'),
  createWorkflow: (payload) =>
    request('/workflows', { method: 'POST', body: JSON.stringify(payload) }),
  getWorkflow: (id) => request(`/workflows/${id}`),
  runTestDesign: (id, allowDeterministicBaseline = false) =>
    request(`/workflows/${id}/design`, {
      method: 'POST',
      body: JSON.stringify({ allowDeterministicBaseline }),
    }),
  approveDesign: (id, payload) =>
    request(`/workflows/${id}/approve-design`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  runApiSuite: (id) => request(`/workflows/${id}/run-api`, { method: 'POST' }),
  runUiSuite: (id) => request(`/workflows/${id}/run-ui`, { method: 'POST' }),
  runDefectTriage: (id) => request(`/workflows/${id}/triage`, { method: 'POST' }),
  completeTriageReview: (id, payload) =>
    request(`/workflows/${id}/complete-triage`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  evaluateRelease: (id) => request(`/workflows/${id}/evaluate-release`, { method: 'POST' }),
  approveRelease: (id, payload) =>
    request(`/workflows/${id}/approve-release`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  terminateWorkflow: (id, reason) =>
    request(`/workflows/${id}/terminate`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  updateTestCase: (id, payload) =>
    request(`/test-cases/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteTestCase: (id) => request(`/test-cases/${id}`, { method: 'DELETE' }),
  updateDefect: (id, payload) =>
    request(`/defects/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  logBugFromDefect: (defectId, payload = {}) =>
    request(`/defects/${defectId}/log-bug`, { method: 'POST', body: JSON.stringify(payload) }),
  approveAndSendBug: (bugId, payload = {}) =>
    request(`/bugs/${bugId}/approve-send`, { method: 'POST', body: JSON.stringify(payload) }),
  compareRuns: (runA, runB) =>
    request(`/runs/compare?runA=${encodeURIComponent(runA)}&runB=${encodeURIComponent(runB)}`),
  getAnalytics: () => request('/analytics'),
  getSettings: () => request('/settings'),
  updateSettings: (payload) =>
    request('/settings', { method: 'PUT', body: JSON.stringify(payload) }),
};
