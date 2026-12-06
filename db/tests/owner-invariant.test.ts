/**
 * Proves the owner invariant from migration 0001 (critique findings S2 and C4):
 * an organization can never be left without an OWNER, including when two
 * demotions run at the same time.
 *
 * Each run creates a throwaway database on the server in DATABASE_URL, applies
 * every migration in db/migrations with Drizzle's migrator, and drops the
 * database at the end, so dev data is never touched.
 *
 * Run with `pnpm test:db` (the compose database must be up: `pnpm db:up`).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

if (existsSync('.env')) process.loadEnvFile('.env');
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');

const testDbName = `taskboard_test_${process.pid}`;
const testUrl = new URL(baseUrl);
testUrl.pathname = `/${testDbName}`;

/** The constraint name the 0001 trigger reports, with SQLSTATE 23514 (check_violation). */
const OWNER_REQUIRED = 'organization_members_owner_required';

type Role = 'owner' | 'admin' | 'member' | 'viewer';

const DEMOTE = `update organization_members set role = 'admin' where organization_id = $1 and user_id = $2`;

let admin: pg.Client; // connected to the base database; creates and drops the test database
let pool: pg.Pool; // the test database, for setup and for checks made outside the transactions under test
const clients: pg.Client[] = [];

before(async () => {
  admin = new pg.Client({ connectionString: baseUrl });
  await admin.connect();
  await admin.query(`drop database if exists ${testDbName} with (force)`);
  await admin.query(`create database ${testDbName}`);
  pool = new pg.Pool({ connectionString: testUrl.toString() });
  await migrate(drizzle(pool), { migrationsFolder: './db/migrations' });
});

after(async () => {
  await Promise.all(clients.map((c) => c.end().catch(() => {})));
  await pool?.end();
  // pool.end() resolves before Postgres has closed every connection. Dropping WITH (FORCE)
  // at that point terminates them mid-close, and pg raises that as an uncaught error that
  // fails the file. So wait until the database has no backends left.
  for (let tries = 0; admin && tries < 100; tries++) {
    const { rows } = await admin.query<{ n: number }>(
      'select count(*)::int as n from pg_stat_activity where datname = $1',
      [testDbName],
    );
    if (rows[0].n === 0) break;
    await sleep(20);
  }
  await admin?.query(`drop database if exists ${testDbName} with (force)`);
  await admin?.end();
});

/** A separate connection, for tests that need their own transaction. */
async function connect(): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: testUrl.toString() });
  await client.connect();
  clients.push(client);
  return client;
}

async function backendPid(client: pg.Client): Promise<number> {
  const { rows } = await client.query<{ pid: number }>('select pg_backend_pid() as pid');
  return rows[0].pid;
}

/** Creates an organization with one new user per role, in order. */
async function seedOrg(roles: Role[]): Promise<{ orgId: string; users: string[] }> {
  const org = await pool.query<{ id: string }>(
    `insert into organizations (name, slug) values ('Test org', $1) returning id`,
    [`org-${randomUUID()}`],
  );
  const orgId = org.rows[0].id;
  const users: string[] = [];
  for (const role of roles) {
    const user = await pool.query<{ id: string }>(`insert into users (email, name) values ($1, $2) returning id`, [
      `${randomUUID()}@example.test`,
      role,
    ]);
    await pool.query(`insert into organization_members (organization_id, user_id, role) values ($1, $2, $3)`, [
      orgId,
      user.rows[0].id,
      role,
    ]);
    users.push(user.rows[0].id);
  }
  return { orgId, users };
}

async function ownerCount(orgId: string, client: pg.ClientBase | pg.Pool = pool): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    `select count(*)::int as n from organization_members where organization_id = $1 and role = 'owner'`,
    [orgId],
  );
  return rows[0].n;
}

async function roleOf(orgId: string, userId: string): Promise<Role | undefined> {
  const { rows } = await pool.query<{ role: Role }>(
    'select role from organization_members where organization_id = $1 and user_id = $2',
    [orgId, userId],
  );
  return rows[0]?.role;
}

function assertOwnerRequired(error: unknown): void {
  assert.ok(error instanceof pg.DatabaseError, `expected a database error, got ${String(error)}`);
  assert.equal(error.code, '23514');
  assert.equal(error.constraint, OWNER_REQUIRED);
}

/** Polls until `pid` is waiting on a lock held by `blockerPid`. False if `settled` resolves first or 5 s pass. */
async function waitUntilBlocked(pid: number, blockerPid: number, settled: Promise<unknown>): Promise<boolean> {
  let done = false;
  void settled.finally(() => {
    done = true;
  });
  const deadline = Date.now() + 5_000;
  while (!done && Date.now() < deadline) {
    const { rows } = await pool.query<{ pids: number[] }>('select pg_blocking_pids($1) as pids', [pid]);
    if (rows[0].pids.includes(blockerPid)) return true;
    await sleep(10);
  }
  return false;
}

test('demoting the only owner is refused', async () => {
  const {
    orgId,
    users: [owner],
  } = await seedOrg(['owner', 'admin']);
  await assert.rejects(pool.query(DEMOTE, [orgId, owner]), (e) => (assertOwnerRequired(e), true));
  assert.equal(await roleOf(orgId, owner), 'owner');
});

test('removing the only owner is refused', async () => {
  const {
    orgId,
    users: [owner],
  } = await seedOrg(['owner', 'admin']);
  await assert.rejects(
    pool.query('delete from organization_members where organization_id = $1 and user_id = $2', [orgId, owner]),
    (e) => (assertOwnerRequired(e), true),
  );
  assert.equal(await roleOf(orgId, owner), 'owner');
});

test('demoting one of two owners is allowed', async () => {
  const {
    orgId,
    users: [a, b],
  } = await seedOrg(['owner', 'owner']);
  await pool.query(DEMOTE, [orgId, a]);
  assert.equal(await roleOf(orgId, a), 'admin');
  assert.equal(await roleOf(orgId, b), 'owner');
});

test('demoting every owner in one statement is refused', async () => {
  // An AFTER trigger sees the statement's end state. A BEFORE trigger would still
  // see the other owners on each row and let this through.
  const { orgId } = await seedOrg(['owner', 'owner', 'admin']);
  await assert.rejects(
    pool.query(`update organization_members set role = 'admin' where organization_id = $1 and role = 'owner'`, [orgId]),
    (e) => (assertOwnerRequired(e), true),
  );
  assert.equal(await ownerCount(orgId), 2);
});

test('transferring ownership in one transaction works when the promotion comes first', async () => {
  const {
    orgId,
    users: [oldOwner, newOwner],
  } = await seedOrg(['owner', 'admin']);
  const c = await connect();
  await c.query('begin');
  await c.query(`update organization_members set role = 'owner' where organization_id = $1 and user_id = $2`, [
    orgId,
    newOwner,
  ]);
  await c.query(DEMOTE, [orgId, oldOwner]);
  await c.query('commit');
  assert.equal(await roleOf(orgId, oldOwner), 'admin');
  assert.equal(await roleOf(orgId, newOwner), 'owner');
});

test('deleting an organization still cascades to its owners', async () => {
  const { orgId } = await seedOrg(['owner', 'member']);
  await pool.query('delete from organizations where id = $1', [orgId]);
  const { rows } = await pool.query<{ n: number }>(
    'select count(*)::int as n from organization_members where organization_id = $1',
    [orgId],
  );
  assert.equal(rows[0].n, 0);
});

test('two demotions at the same time: the second waits for the first, then is refused', async () => {
  const {
    orgId,
    users: [a, b],
  } = await seedOrg(['owner', 'owner']);
  const c1 = await connect();
  const c2 = await connect();
  const [pid1, pid2] = await Promise.all([backendPid(c1), backendPid(c2)]);

  await c1.query('begin');
  await c2.query('begin');
  // The API's own last-owner check passes in both transactions, because neither
  // has committed: each sees two owners. This is the write skew in critique C4.
  assert.equal(await ownerCount(orgId, c1), 2);
  assert.equal(await ownerCount(orgId, c2), 2);

  await c1.query(DEMOTE, [orgId, a]); // c1 now holds the organization lock until it ends
  const c2Demote: Promise<unknown> = c2.query(DEMOTE, [orgId, b]).then(
    () => null,
    (error: unknown) => error,
  );
  // Force the overlap instead of leaving it to timing: wait until c2 is queued
  // behind c1. Without the trigger (v1), c2's update finishes at once instead.
  const blocked = await waitUntilBlocked(pid2, pid1, c2Demote);

  await c1.query('commit');
  const c2Error = await c2Demote;
  await c2.query(c2Error ? 'rollback' : 'commit');

  assert.equal(await ownerCount(orgId), 1, 'exactly one owner must remain');
  assert.equal(await roleOf(orgId, b), 'owner');
  assertOwnerRequired(c2Error);
  assert.ok(blocked, "the second demotion should have waited for the first one's lock");
});

test("an open demotion doesn't block other writes in the organization", async () => {
  // The trigger locks the organization row FOR NO KEY UPDATE. Foreign-key checks
  // against organizations take KEY SHARE, which that lock doesn't conflict with;
  // FOR UPDATE would make this insert wait until the demotion ends.
  const {
    orgId,
    users: [a, b],
  } = await seedOrg(['owner', 'owner']);
  const c1 = await connect();
  const c2 = await connect();
  await c1.query('begin');
  await c1.query(DEMOTE, [orgId, a]);

  await c2.query(`set statement_timeout = '2s'`);
  await c2.query(`insert into projects (organization_id, name, created_by_id) values ($1, 'Unblocked', $2)`, [
    orgId,
    b,
  ]);

  await c1.query('rollback');
});
