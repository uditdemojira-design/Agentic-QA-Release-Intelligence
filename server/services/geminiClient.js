import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';
import { getSettingsMap } from '../db/database.js';

/**
 * Checks whether a Gemini API key is configured on the server.
 * Note: An optional runtime override can be stored in process.env.GEMINI_API_KEY
 * via the server Settings endpoint (never sent back to the frontend).
 * @returns {boolean}
 */
export function isGeminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY || config.geminiApiKey);
}

/**
 * Invokes Google Gemini with a structured prompt and expects JSON output.
 * Explicitly reports availability, latency, and token usage.
 * Never fabricates AI responses when the API key is missing or the call fails.
 *
 * @param {Object} params
 * @param {string} params.systemInstruction
 * @param {string} params.prompt
 * @param {Object} [params.responseSchema]
 * @returns {Promise<{
 *   ok: boolean,
 *   data: any,
 *   model: string,
 *   latencyMs: number,
 *   promptTokens: number,
 *   outputTokens: number,
 *   error?: string
 * }>}
 */
export async function callGeminiStructured({ systemInstruction, prompt, responseSchema }) {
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
      error: 'GEMINI_API_KEY is not configured on the server. Set it in .env or Settings to enable AI agents.',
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
