import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

/**
 * Static and default runtime configuration.
 * Secrets like GEMINI_API_KEY remain strictly on the server.
 */
export const config = {
  rootDir: ROOT_DIR,
  port: Number(process.env.PORT) || 4000,
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  defaultTargetUrl: process.env.TARGET_APP_URL || 'http://localhost:3000',
  defaultEnvironment: process.env.TARGET_ENVIRONMENT || 'local-docker',
  playwrightHeadless: process.env.PLAYWRIGHT_HEADLESS !== 'false',
  playwrightTimeoutMs: Number(process.env.PLAYWRIGHT_TIMEOUT_MS) || 300000000,
  dbPath: path.join(ROOT_DIR, 'data', 'qa_command_center.db'),
  artifactsDir: path.join(ROOT_DIR, 'artifacts'),
};
