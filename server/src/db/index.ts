import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { env } from '../config/env.js';
import * as schema from './schema.js';

export const sqlite = new Database(env.dbPath);

sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('synchronous = NORMAL');
sqlite.pragma('busy_timeout = 5000');

export function initializeDatabase(): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS github_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL,
      encrypted_token TEXT NOT NULL,
      iv TEXT NOT NULL,
      auth_tag TEXT NOT NULL,
      github_login TEXT,
      github_avatar_url TEXT,
      token_type TEXT NOT NULL DEFAULT 'fine-grained',
      is_active INTEGER NOT NULL DEFAULT 1,
      last_verified_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pinned_repositories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      github_repo_id INTEGER NOT NULL UNIQUE,
      owner TEXT NOT NULL,
      name TEXT NOT NULL,
      full_name TEXT NOT NULL,
      description TEXT,
      default_branch TEXT NOT NULL DEFAULT 'main',
      is_private INTEGER NOT NULL DEFAULT 0,
      html_url TEXT NOT NULL,
      last_synced_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_pinned_repos_full_name ON pinned_repositories(full_name);

    CREATE TABLE IF NOT EXISTS workflows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      github_workflow_id INTEGER NOT NULL UNIQUE,
      repo_id INTEGER NOT NULL REFERENCES pinned_repositories(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      path TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'active',
      html_url TEXT NOT NULL,
      badge_url TEXT,
      is_starred INTEGER NOT NULL DEFAULT 0,
      supports_dispatch INTEGER NOT NULL DEFAULT 0,
      dispatch_inputs_json TEXT NOT NULL DEFAULT '[]',
      yaml_sha TEXT,
      last_run_status TEXT,
      last_run_conclusion TEXT,
      last_run_at TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_workflows_repo_id ON workflows(repo_id);

    CREATE TABLE IF NOT EXISTS workflow_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      github_run_id INTEGER NOT NULL UNIQUE,
      repo_id INTEGER NOT NULL REFERENCES pinned_repositories(id) ON DELETE CASCADE,
      workflow_id INTEGER REFERENCES workflows(id) ON DELETE SET NULL,
      github_workflow_id INTEGER NOT NULL,
      workflow_name TEXT NOT NULL,
      run_number INTEGER NOT NULL,
      event TEXT NOT NULL,
      status TEXT NOT NULL,
      conclusion TEXT,
      head_branch TEXT,
      head_sha TEXT,
      commit_message TEXT,
      actor_login TEXT,
      actor_avatar_url TEXT,
      html_url TEXT NOT NULL,
      started_at TEXT,
      completed_at TEXT,
      duration_ms INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_runs_repo_created ON workflow_runs(repo_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_runs_status ON workflow_runs(status);
    CREATE INDEX IF NOT EXISTS idx_runs_conclusion ON workflow_runs(conclusion);
    CREATE INDEX IF NOT EXISTS idx_runs_github_workflow_id ON workflow_runs(github_workflow_id);

    CREATE TABLE IF NOT EXISTS webhook_deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delivery_id TEXT NOT NULL UNIQUE,
      event_type TEXT NOT NULL,
      repo_full_name TEXT,
      action TEXT,
      verified INTEGER NOT NULL DEFAULT 0,
      received_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_received ON webhook_deliveries(received_at);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      is_encrypted INTEGER NOT NULL DEFAULT 0,
      iv TEXT,
      auth_tag TEXT,
      updated_at TEXT NOT NULL
    );
  `);

  // Idempotent column migrations for existing SQLite databases
  const workflowColumns = sqlite
    .prepare("PRAGMA table_info('workflows')")
    .all() as Array<{ name: string }>;
  if (!workflowColumns.some((col) => col.name === 'is_starred')) {
    sqlite.exec('ALTER TABLE workflows ADD COLUMN is_starred INTEGER NOT NULL DEFAULT 0;');
  }
}

export const db = drizzle(sqlite, { schema });
