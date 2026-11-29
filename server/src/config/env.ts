import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..', '..');

dotenv.config({ path: path.join(rootDir, '.env') });

const isProduction = process.env.NODE_ENV === 'production';

const defaultDataDir = isProduction ? '/app/data' : path.join(rootDir, 'data');
const dataDir = path.resolve(process.env.DATA_DIR || defaultDataDir);

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

function resolveAppVersion(): string {
  const fromEnv = process.env.APP_VERSION?.trim();
  if (fromEnv) {
    return fromEnv.replace(/^v/i, '');
  }

  try {
    const pkgPath = path.join(rootDir, 'package.json');
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const parsed = JSON.parse(raw) as { version?: string };
    if (parsed.version && parsed.version.trim().length > 0) {
      return parsed.version.trim().replace(/^v/i, '');
    }
  } catch {
    // Fallback to default version if root package.json is unreadable
  }

  return '1.0.0';
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
  port: Number.parseInt(process.env.PORT || '3000', 10) || 3000,
  host: process.env.HOST || '0.0.0.0',
  dataDir,
  dbPath: process.env.DATABASE_PATH || path.join(dataDir, 'app.db'),
  secretFilePath: path.join(dataDir, '.secret'),
  appSecret: process.env.APP_SECRET?.trim() || '',
  appVersion: resolveAppVersion(),
  githubRepo: process.env.GITHUB_REPO?.trim() || 'TheSytx/ActionDeck',
  disableUpdateCheck: process.env.DISABLE_UPDATE_CHECK === 'true',
  initialAdminPassword: process.env.ADMIN_PASSWORD?.trim() || '',
  initialGithubToken: process.env.GITHUB_TOKEN?.trim() || '',
  initialWebhookSecret: process.env.GITHUB_WEBHOOK_SECRET?.trim() || '',
  clientDistDir: path.resolve(rootDir, 'client', 'dist'),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
} as const;
