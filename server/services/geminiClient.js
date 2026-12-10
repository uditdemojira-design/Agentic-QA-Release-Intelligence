import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';
import { getSettingsMap } from '../db/database.js';

/**
 * Returns the active AI provider ('groq' or 'gemini') based on settings/env.
 * Auto-selects 'groq' if GROQ_API_KEY is set and GEMINI_API_KEY is not.
 * @returns {'gemini' | 'groq'}
 */
export function getActiveAiProvider() {
  const settings = getSettingsMap();
  const explicit = settings.aiProvider || process.env.AI_PROVIDER;
  if (explicit === 'groq' || explicit === 'gemini') {
    return explicit;
  }
  if ((process.env.GEMINI_API_KEY || config.geminiApiKey) && !process.env.GROQ_API_KEY) {
    return 'gemini';
  }
  return 'groq';
}

/**
 * Checks whether the active AI provider has an API key configured on the server.
 * @returns {boolean}
 */
export function isGeminiConfigured() {
  const provider = getActiveAiProvider();
  if (provider === 'groq') {
    return Boolean(process.env.GROQ_API_KEY);
  }
  return Boolean(process.env.GEMINI_API_KEY || config.geminiApiKey);
}

/**
 * Invokes the configured AI provider (Google Gemini or Groq OpenAI-compatible API)
 * with a structured prompt and expects JSON output.
 * Never fabricates AI responses when the API key is missing or the call fails.
 *
 * @param {Object} params
 * @param {string} params.systemInstruction
 * @param {string} params.prompt
 * @param {Object} [params.responseSchema]
 */
export async function callGeminiStructured({ systemInstruction, prompt, responseSchema }) {
  const provider = getActiveAiProvider();
  if (provider === 'groq') {
    return callGroqStructured({ systemInstruction, prompt });
  }
  return callGoogleGeminiStructured({ systemInstruction, prompt, responseSchema });
}

async function callGroqStructured({ systemInstruction, prompt }) {
  const apiKey = process.env.GROQ_API_KEY || '';
  const settings = getSettingsMap();
  let model = settings.groqModel || process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';

  if (!apiKey) {
    return {
      ok: false,
      data: null,
      model,
      latencyMs: 0,
      promptTokens: 0,
      outputTokens: 0,
      error: 'GROQ_API_KEY is not configured on the server. Add it in Render Env Vars or Settings.',
    };
  }

  const startedAt = Date.now();
  try {
    let attempt = await sendGroqChat({ apiKey, model, systemInstruction, prompt });

    // If strict json_object mode failed on this Groq model, retry once without response_format and extract JSON
    if (
      !attempt.ok &&
      attempt.error &&
      (attempt.error.toLowerCase().includes('json') || attempt.error.includes('failed_generation'))
    ) {
      attempt = await sendGroqChat({
        apiKey,
        model,
        systemInstruction,
        prompt,
        useJsonMode: false,
      });
    }

    // If the configured model is unavailable on this Groq account, auto-discover an available chat model
    if (
      !attempt.ok &&
      attempt.error &&
      (attempt.error.includes('does not exist') || attempt.error.includes('not have access'))
    ) {
      const fallbackModel = await discoverAvailableGroqModel(apiKey);
      if (fallbackModel && fallbackModel !== model) {
        model = fallbackModel;
        attempt = await sendGroqChat({ apiKey, model, systemInstruction, prompt });
      }
    }

    const latencyMs = Date.now() - startedAt;
    if (!attempt.ok) {
      return {
        ok: false,
        data: null,
        model,
        latencyMs,
        promptTokens: 0,
        outputTokens: 0,
        error: attempt.error,
      };
    }

    return {
      ok: true,
      data: attempt.data,
      model,
      latencyMs,
      promptTokens: attempt.promptTokens,
      outputTokens: attempt.outputTokens,
    };
  } catch (err) {
    return {
      ok: false,
      data: null,
      model,
      latencyMs: Date.now() - startedAt,
      promptTokens: 0,
      outputTokens: 0,
      error: err instanceof Error ? err.message : 'Unknown Groq API error',
    };
  }
}

async function sendGroqChat({ apiKey, model, systemInstruction, prompt, useJsonMode = true }) {
  const body = {
    model,
    temperature: 0.2,
    messages: [
      { role: 'system', content: `${systemInstruction}\nReturn ONLY a valid JSON object, no markdown fences or extra commentary.` },
      { role: 'user', content: prompt },
    ],
  };
  if (useJsonMode) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  const json = await res.json();
  if (!res.ok) {
    return {
      ok: false,
      error: json.error?.message || `Groq API returned HTTP ${res.status}`,
    };
  }

  const rawText = json.choices?.[0]?.message?.content || '{}';
  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  const jsonSlice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? cleaned.slice(firstBrace, lastBrace + 1)
      : cleaned;
  const parsed = JSON.parse(jsonSlice);
  const usage = json.usage || {};
  return {
    ok: true,
    data: parsed,
    promptTokens: usage.prompt_tokens || 0,
    outputTokens: usage.completion_tokens || 0,
  };
}

async function discoverAvailableGroqModel(apiKey) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const ids = (json.data || []).map((m) => m.id).filter(Boolean);
    const preferred = [
      'llama-3.1-8b-instant',
      'llama-3.3-70b-versatile',
      'meta-llama/llama-4-scout-17b-16e-instruct',
      'openai/gpt-oss-120b',
      'qwen/qwen3-32b',
    ];
    for (const p of preferred) {
      if (ids.includes(p)) return p;
    }
    return ids.find((id) => !id.includes('whisper') && !id.includes('guard')) || null;
  } catch {
    return null;
  }
}

async function callGoogleGeminiStructured({ systemInstruction, prompt, responseSchema }) {
  const apiKey = process.env.GEMINI_API_KEY || config.geminiApiKey;
  const settings = getSettingsMap();
  const model = settings.geminiModel || config.geminiModel;

  if (!apiKey) {
    return {
      ok: false,
      data: null,
      model,
      latencyMs: 0,
      promptTokens: 0,
      outputTokens: 0,
      error: 'GEMINI_API_KEY is not configured on the server. Set it in .env, Render, or Settings.',
    };
  }

  const startedAt = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    const generateConfig = {
      systemInstruction,
      responseMimeType: 'application/json',
      temperature: 0.2,
    };

    if (responseSchema) {
      generateConfig.responseSchema = responseSchema;
    }

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: generateConfig,
    });

    const latencyMs = Date.now() - startedAt;
    const rawText = response.text || '';
    const parsed = JSON.parse(rawText);
    const usage = response.usageMetadata || {};

    return {
      ok: true,
      data: parsed,
      model,
      latencyMs,
      promptTokens: usage.promptTokenCount || 0,
      outputTokens: usage.candidatesTokenCount || 0,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    return {
      ok: false,
      data: null,
      model,
      latencyMs,
      promptTokens: 0,
      outputTokens: 0,
      error: err instanceof Error ? err.message : 'Unknown Gemini API error',
    };
  }
}
