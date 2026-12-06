/**
 * Test harness for the API.
 *
 * - setupApi(fixtures) creates a throwaway database on the server in DATABASE_URL, applies
 *   every migration with Drizzle's migrator (as db/tests/owner-invariant.test.ts does), runs
 *   `fixtures`, and drops the database after the file's tests. Dev data is never touched.
 *   Fixtures run inside the same hook because node:test starts root-level `before` hooks
 *   without waiting for the previous one to finish.
 * - gql() sends a request through the real Yoga app, as a given user, without opening a port.
 *   It logs in the way the board does after login: with a session cookie. The session row is
 *   written into the test database with plain SQL (createSession), so the app has no test-only
 *   way in, and every request goes through the same session lookup as the board's.
 * - request() sends any other request: /auth routes, other content types, other headers.
 * - queries records every SQL statement the app sends, for the batching test.
 * - The fixture builders write with plain SQL, so the data under test doesn't depend on the
 *   code under test.
 *
 * Needs the compose database: `pnpm db:up`.
 */
import { existsSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import type { Role, StatusCategory } from '../../db/schema.ts';
import { createApp, createDb } from '../src/app.ts';

process.env.NODE_ENV = 'test'; // quiets Yoga's request logging

const fromRoot = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
if (existsSync(fromRoot('.env'))) process.loadEnvFile(fromRoot('.env'));
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');

// GraphQL responses are checked field by field in the tests.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
export type GqlResult = {
  status: number;
  data?: Json;
  errors?: { message: string; extensions?: { code?: string } }[];
};

export function setupApi(fixtures: (pool: pg.Pool) => Promise<void>) {
  const dbName = `taskboard_api_test_${process.pid}`;
  const testUrl = new URL(baseUrl!);
  testUrl.pathname = `/${dbName}`;
  const admin = new pg.Client({ connectionString: baseUrl });
  const pool = new pg.Pool({ connectionString: testUrl.toString() }); // connects lazily
  const queries: string[] = [];
  const yoga = createApp(createDb(pool, { logQuery: (query) => void queries.push(query) }));
  /** One session per user, created on the user's first gql() call. */
  const tokens = new Map<string, Promise<string>>();

  before(async () => {
    await admin.connect();
    await admin.query(`drop database if exists ${dbName} with (force)`);
    await admin.query(`create database ${dbName}`);
    await migrate(drizzle(pool), { migrationsFolder: fromRoot('db/migrations') });
    await fixtures(pool);
  });

  after(async () => {
    await pool.end();
    // pool.end() resolves before Postgres has closed every connection. Dropping WITH (FORCE)
    // at that point terminates them mid-close, and pg raises that as an uncaught error that
    // fails the file. So wait until the database has no backends left.
    for (let tries = 0; tries < 100; tries++) {
      const { rows } = await admin.query<{ n: number }>(
        'select count(*)::int as n from pg_stat_activity where datname = $1',
        [dbName],
      );
      if (rows[0].n === 0) break;
      await sleep(20);
    }
    await admin.query(`drop database if exists ${dbName} with (force)`);
    await admin.end();
  });

  return {
    pool,
    queries,
    /** Runs a GraphQL request as `userId`, with a session cookie (null: no cookie). */
    async gql(userId: string | null, query: string, variables?: Record<string, unknown>): Promise<GqlResult> {
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (userId) {
        if (!tokens.has(userId)) tokens.set(userId, createSession(pool, userId));
        headers.cookie = `taskboard_session=${await tokens.get(userId)}`;
      }
      const response = await yoga.fetch('http://test/graphql', {
        method: 'POST',
        headers,
        body: JSON.stringify({ query, variables }),
      });
      return { status: response.status, ...((await response.json()) as object) };
    },
    /** Any request to the app, e.g. `request('/auth/login', { method: 'POST', ... })`. */
    request: (path: string, init: RequestInit = {}) => yoga.fetch(`http://test${path}`, init),
  };
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

export async function createUser(pool: pg.Pool, name: string, email = `${randomUUID()}@example.test`): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(`insert into users (email, name) values ($1, $2) returning id`, [
    email,
    name,
  ]);
  return rows[0].id;
}

/**
 * A session for `userId`, as login creates one; returns the cookie's token. The stored id is
 * the token's SHA-256, computed by Postgres, not by the app. `expiresIn` is a Postgres interval
 * (negative for an expired session).
 */
export async function createSession(pool: pg.Pool, userId: string, expiresIn = '1 hour'): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await pool.query(
    `insert into sessions (id, user_id, expires_at)
     values (encode(sha256(convert_to($1, 'UTF8')), 'hex'), $2, now() + $3::interval)`,
    [token, userId, expiresIn],
  );
  return token;
}

/** An organization with its settings row, unless `settings: false`. */
export async function createOrg(pool: pg.Pool, opts: { timezone?: string; settings?: boolean } = {}): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into organizations (name, slug) values ('Org', $1) returning id`,
    [`org-${randomUUID()}`],
  );
  if (opts.settings !== false) {
    await pool.query(`insert into organization_settings (organization_id, timezone) values ($1, $2)`, [
      rows[0].id,
      opts.timezone ?? 'UTC',
    ]);
  }
  return rows[0].id;
}

export async function addMember(pool: pg.Pool, orgId: string, userId: string, role: Role = 'member') {
  await pool.query(`insert into organization_members (organization_id, user_id, role) values ($1, $2, $3)`, [
    orgId,
    userId,
    role,
  ]);
}

export type Project = { id: string; orgId: string; status: Record<StatusCategory, string> };

/** A project with one status per category, in board order. */
export async function createProject(
  pool: pg.Pool,
  orgId: string,
  creatorId: string,
  name = 'Project',
): Promise<Project> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into projects (organization_id, name, created_by_id) values ($1, $2, $3) returning id`,
    [orgId, name, creatorId],
  );
  const id = rows[0].id;
  const columns: [StatusCategory, string][] = [
    ['backlog', 'Backlog'],
    ['unstarted', 'Todo'],
    ['started', 'In Progress'],
    ['completed', 'Done'],
    ['canceled', 'Canceled'],
  ];
  const status = {} as Record<StatusCategory, string>;
  for (const [position, [category, statusName]] of columns.entries()) {
    const s = await pool.query<{ id: string }>(
      `insert into project_statuses (organization_id, project_id, name, category, position)
       values ($1, $2, $3, $4, $5) returning id`,
      [orgId, id, statusName, category, position],
    );
    status[category] = s.rows[0].id;
  }
  return { id, orgId, status };
}

export type TaskSpec = {
  creatorId: string;
  category?: StatusCategory;
  assigneeId?: string | null;
  priority?: number;
  /** Days from today in `timezone` (UTC by default); null for no due date. */
  dueInDays?: number | null;
  timezone?: string;
  /** Soft-deleted by this user. */
  deletedBy?: string;
  labelIds?: string[];
};

export async function createTask(pool: pg.Pool, project: Project, spec: TaskSpec): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into tasks (organization_id, project_id, status_id, creator_id, assignee_id, title, priority,
                        due_date, deleted_at, deleted_by_id)
     values ($1, $2, $3, $4, $5, 'Task', $6,
             case when $7::int is null then null else (now() at time zone $8)::date + $7::int end,
             case when $9::uuid is null then null else now() end, $9)
     returning id`,
    [
      project.orgId,
      project.id,
      project.status[spec.category ?? 'unstarted'],
      spec.creatorId,
      spec.assigneeId ?? null,
      spec.priority ?? 0,
      spec.dueInDays ?? null,
      spec.timezone ?? 'UTC',
      spec.deletedBy ?? null,
    ],
  );
  for (const labelId of spec.labelIds ?? []) {
    await pool.query(`insert into task_labels (organization_id, task_id, label_id) values ($1, $2, $3)`, [
      project.orgId,
      rows[0].id,
      labelId,
    ]);
  }
  return rows[0].id;
}

export async function createLabel(pool: pg.Pool, orgId: string, name: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into labels (organization_id, name) values ($1, $2) returning id`,
    [orgId, name],
  );
  return rows[0].id;
}

/** Ids from a connection, in the order returned. */
export const ids = (connection: { edges: { node: { id: string } }[] }) => connection.edges.map((e) => e.node.id);

/** The same ids, sorted, for comparing sets. */
export const sorted = (values: string[]) => [...values].sort();

// ---------------------------------------------------------------------------
// Reading back what the mutations wrote
// ---------------------------------------------------------------------------

export type ActivityRow = {
  actorId: string | null;
  action: string;
  field: string | null;
  oldValue: unknown;
  newValue: unknown;
};

/** A task's activity rows, oldest first. */
export async function activityOf(pool: pg.Pool, taskId: string): Promise<ActivityRow[]> {
  const { rows } = await pool.query<ActivityRow>(
    `select actor_id as "actorId", action, field, old_value as "oldValue", new_value as "newValue"
     from task_activities where task_id = $1 order by id`,
    [taskId],
  );
  return rows;
}

/** Row counts of every table a task mutation writes, to prove a refused one wrote nothing. */
export async function writeCounts(pool: pg.Pool) {
  const { rows } = await pool.query<{ tasks: number; taskLabels: number; activities: number; deleted: number }>(
    `select (select count(*)::int from tasks) as tasks,
            (select count(*)::int from task_labels) as "taskLabels",
            (select count(*)::int from task_activities) as activities,
            (select count(*)::int from tasks where deleted_at is not null) as deleted`,
  );
  return rows[0];
}
