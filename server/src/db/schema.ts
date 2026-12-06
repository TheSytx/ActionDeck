import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_sessions_user_id').on(table.userId)]
);

export const githubTokens = sqliteTable('github_tokens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  label: text('label').notNull(),
  encryptedToken: text('encrypted_token').notNull(),
  iv: text('iv').notNull(),
  authTag: text('auth_tag').notNull(),
  githubLogin: text('github_login'),
  githubAvatarUrl: text('github_avatar_url'),
  tokenType: text('token_type').notNull().default('fine-grained'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  lastVerifiedAt: text('last_verified_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const pinnedRepositories = sqliteTable(
  'pinned_repositories',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    githubRepoId: integer('github_repo_id').notNull().unique(),
    owner: text('owner').notNull(),
    name: text('name').notNull(),
    fullName: text('full_name').notNull(),
    description: text('description'),
    defaultBranch: text('default_branch').notNull().default('main'),
    isPrivate: integer('is_private', { mode: 'boolean' }).notNull().default(false),
    htmlUrl: text('html_url').notNull(),
    lastSyncedAt: text('last_synced_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [uniqueIndex('idx_pinned_repos_full_name').on(table.fullName)]
);

export const workflows = sqliteTable(
  'workflows',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    githubWorkflowId: integer('github_workflow_id').notNull().unique(),
    repoId: integer('repo_id')
      .notNull()
      .references(() => pinnedRepositories.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    path: text('path').notNull(),
    state: text('state').notNull().default('active'),
    htmlUrl: text('html_url').notNull(),
    badgeUrl: text('badge_url'),
    isStarred: integer('is_starred', { mode: 'boolean' }).notNull().default(false),
    supportsDispatch: integer('supports_dispatch', { mode: 'boolean' }).notNull().default(false),
    dispatchInputsJson: text('dispatch_inputs_json').notNull().default('[]'),
    yamlSha: text('yaml_sha'),
    lastRunStatus: text('last_run_status'),
    lastRunConclusion: text('last_run_conclusion'),
    lastRunAt: text('last_run_at'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_workflows_repo_id').on(table.repoId)]
);

export const workflowRuns = sqliteTable(
  'workflow_runs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    githubRunId: integer('github_run_id').notNull().unique(),
    repoId: integer('repo_id')
      .notNull()
      .references(() => pinnedRepositories.id, { onDelete: 'cascade' }),
    workflowId: integer('workflow_id').references(() => workflows.id, { onDelete: 'set null' }),
    githubWorkflowId: integer('github_workflow_id').notNull(),
    workflowName: text('workflow_name').notNull(),
    runNumber: integer('run_number').notNull(),
    event: text('event').notNull(),
    status: text('status').notNull(),
    conclusion: text('conclusion'),
    headBranch: text('head_branch'),
    headSha: text('head_sha'),
    commitMessage: text('commit_message'),
    actorLogin: text('actor_login'),
    actorAvatarUrl: text('actor_avatar_url'),
    htmlUrl: text('html_url').notNull(),
    startedAt: text('started_at'),
    completedAt: text('completed_at'),
    durationMs: integer('duration_ms'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_runs_repo_created').on(table.repoId, table.createdAt),
    index('idx_runs_status').on(table.status),
    index('idx_runs_conclusion').on(table.conclusion),
    index('idx_runs_github_workflow_id').on(table.githubWorkflowId),
  ]
);

export const webhookDeliveries = sqliteTable(
  'webhook_deliveries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    deliveryId: text('delivery_id').notNull().unique(),
    eventType: text('event_type').notNull(),
    repoFullName: text('repo_full_name'),
    action: text('action'),
    verified: integer('verified', { mode: 'boolean' }).notNull().default(false),
    receivedAt: text('received_at').notNull(),
  },
  (table) => [index('idx_webhook_deliveries_received').on(table.receivedAt)]
);

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  isEncrypted: integer('is_encrypted', { mode: 'boolean' }).notNull().default(false),
  iv: text('iv'),
  authTag: text('auth_tag'),
  updatedAt: text('updated_at').notNull(),
});
