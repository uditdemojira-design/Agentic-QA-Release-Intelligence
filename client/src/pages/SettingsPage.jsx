import React, { useState, useEffect } from 'react';
import { Save, RefreshCw, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../api/client';

export function SettingsPage({ onRefreshHealth, toast }) {
  const [form, setForm] = useState({
    targetUrl: 'http://localhost:3000',
    environment: 'local-docker',
    aiProvider: 'groq',
    geminiModel: 'gemini-2.5-flash',
    groqModel: 'llama-3.3-70b-versatile',
    geminiApiKey: '',
    groqApiKey: '',
    browser: 'chromium',
    headless: 'true',
    timeoutMs: '300000000',
    minApiTests: '15',
    minUiTests: '10',
    geminiConfigured: false,
  });
  const [health, setHealth] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const [s, h] = await Promise.all([api.getSettings(), api.getHealth()]);
        setForm((prev) => ({ ...prev, ...s, geminiApiKey: '' }));
        setHealth(h);
      } catch (err) {
        toast(err.message, 'error');
      }
    };
    load();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.updateSettings(form);
      setForm((prev) => ({ ...prev, ...updated, geminiApiKey: '' }));
      const h = await api.getHealth();
      setHealth(h);
      onRefreshHealth();
      toast('Settings saved successfully', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnectivity = async () => {
    try {
      const h = await api.getHealth();
      setHealth(h);
      onRefreshHealth();
      toast(
        h.targetReachable
          ? `Connected to ${h.targetUrl}`
          : `Target ${h.targetUrl} is not reachable`,
        h.targetReachable ? 'success' : 'warning'
      );
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div className="enterprise-card p-5 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Platform Configuration</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure Gemini AI (stored server-side only), OWASP Juice Shop URL, and Playwright options.
          </p>
        </div>
        <button
          onClick={handleTestConnectivity}
          className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Test Connectivity
        </button>
      </div>

      {health && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="enterprise-card p-4 flex items-center justify-between">
            <span className="text-xs text-slate-300">Target Application ({health.targetUrl})</span>
            {health.targetReachable ? (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-semibold">
                <CheckCircle2 className="w-4 h-4" /> Reachable
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-red-400 font-semibold">
                <XCircle className="w-4 h-4" /> Unreachable
              </span>
            )}
          </div>
          <div className="enterprise-card p-4 flex items-center justify-between">
            <span className="text-xs text-slate-300">
              AI Provider ({health.aiProvider === 'groq' ? 'Groq Llama 3.3' : 'Google Gemini'})
            </span>
            {health.geminiConfigured ? (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-semibold">
                <CheckCircle2 className="w-4 h-4" /> Configured
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-amber-400 font-semibold">
                <XCircle className="w-4 h-4" /> Not Configured
              </span>
            )}
          </div>
        </div>
      )}

      <form onSubmit={handleSave} className="enterprise-card p-6 space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-slate-400 block mb-1">Target Application Base URL</label>
            <input
              value={form.targetUrl}
              onChange={(e) => setForm({ ...form, targetUrl: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Environment</label>
            <select
              value={form.environment}
              onChange={(e) => setForm({ ...form, environment: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
            >
              <option value="local-docker">local-docker</option>
              <option value="staging">staging</option>
              <option value="qa-sandbox">qa-sandbox</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="text-slate-400 block mb-1">AI Provider</label>
            <select
              value={form.aiProvider}
              onChange={(e) => setForm({ ...form, aiProvider: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
            >
              <option value="groq">Groq (Free Open-Source Llama 3.3)</option>
              <option value="gemini">Google Gemini</option>
            </select>
          </div>
          <div>
            <label className="text-slate-400 block mb-1">
              {form.aiProvider === 'groq' ? 'Groq Model' : 'Gemini Model'}
            </label>
            <input
              value={form.aiProvider === 'groq' ? form.groqModel : form.geminiModel}
              onChange={(e) =>
                form.aiProvider === 'groq'
                  ? setForm({ ...form, groqModel: e.target.value })
                  : setForm({ ...form, geminiModel: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">
              {form.aiProvider === 'groq'
                ? 'Groq API Key (gsk_...)'
                : 'Gemini API Key'}
            </label>
            <input
              type="password"
              value={form.aiProvider === 'groq' ? form.groqApiKey : form.geminiApiKey}
              onChange={(e) =>
                form.aiProvider === 'groq'
                  ? setForm({ ...form, groqApiKey: e.target.value })
                  : setForm({ ...form, geminiApiKey: e.target.value })
              }
              placeholder={form.geminiConfigured ? '•••••••• (Configured)' : 'Paste API key...'}
              className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="text-slate-400 block mb-1">Playwright Headless</label>
            <select
              value={form.headless}
              onChange={(e) => setForm({ ...form, headless: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
            >
              <option value="true">true (Headless)</option>
              <option value="false">false (Headed)</option>
            </select>
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Timeout (ms)</label>
            <input
              type="number"
              value={form.timeoutMs}
              onChange={(e) => setForm({ ...form, timeoutMs: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Min API / UI Tests</label>
            <div className="flex gap-2">
              <input
                type="number"
                value={form.minApiTests}
                onChange={(e) => setForm({ ...form, minApiTests: e.target.value })}
                className="w-1/2 px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
              />
              <input
                type="number"
                value={form.minUiTests}
                onChange={(e) => setForm({ ...form, minUiTests: e.target.value })}
                className="w-1/2 px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-slate-100"
              />
            </div>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white inline-flex items-center gap-2"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>
      </form>
    </div>
  );
}
