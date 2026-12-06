/**
 * Dev seed for the Task Board: two organizations, four projects, about 300 tasks.
 *
 * Every user logs in with their first name @example.test and the dev password below
 * (listed in the READMEs; dev only). Users keep fixed ids, so the data is the same on every run.
 * Ada belongs to both organizations and Ben only to Acme: the setup R2 is about
 * (docs/migration-0001.md §3). As Ben, Ada's assignedTasks shows only her Acme tasks.
 *
 * Viewers (Eli) never create a task and are never assigned one: viewers can't write, and the
 * API refuses a viewer as assignee (docs/ASSUMPTIONS.md).
 *
 * Run on a freshly migrated database: `pnpm db:reset && pnpm db:seed`. The data is
 * generated from a fixed random seed, so every run produces the same tasks; due dates are
 * relative to today, so some are always overdue.
 */
import { existsSync } from 'node:fs';
import pg from 'pg';
import { hashPassword } from './password.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');

/** Dev only, shared by every seeded user. */
const DEV_PASSWORD = 'taskboard-dev';
const emailOf = (user: { name: string }) => `${user.name.split(' ')[0].toLowerCase()}@example.test`;

const USERS = {
  ada: { id: '01970000-0000-7000-8000-00000000000a', name: 'Ada Okafor' },
  ben: { id: '01970000-0000-7000-8000-00000000000b', name: 'Ben Halvorsen' },
  chen: { id: '01970000-0000-7000-8000-00000000000c', name: 'Chen Wei' },
  dana: { id: '01970000-0000-7000-8000-00000000000d', name: 'Dana Ruiz' },
  eli: { id: '01970000-0000-7000-8000-00000000000e', name: 'Eli Novak' },
  fay: { id: '01970000-0000-7000-8000-00000000000f', name: 'Fay Mensah' },
};
type UserKey = keyof typeof USERS;

const ORGS = [
  {
    name: 'Acme',
    slug: 'acme',
    timezone: 'America/New_York',
    members: { ada: 'owner', dana: 'admin', ben: 'member', eli: 'viewer' } as Record<string, string>,
    projects: [
      { name: 'Website relaunch', tasks: 160 },
      { name: 'Mobile app', tasks: 60 },
      { name: 'Legacy CRM', tasks: 8, archived: true },
    ],
  },
  {
    name: 'Globex',
    slug: 'globex',
    timezone: 'Europe/Berlin',
    members: { chen: 'owner', ada: 'member', fay: 'member' } as Record<string, string>,
    projects: [{ name: 'Platform', tasks: 70 }],
  },
];

/** Board columns. "In Review" shows that statuses are per project, not fixed. */
const STATUSES = [
  { name: 'Backlog', category: 'backlog', color: '#94a3b8', weight: 2 },
  { name: 'Todo', category: 'unstarted', color: '#64748b', weight: 3 },
  { name: 'In Progress', category: 'started', color: '#3b82f6', weight: 3 },
  { name: 'In Review', category: 'started', color: '#a855f7', weight: 1 },
  { name: 'Done', category: 'completed', color: '#22c55e', weight: 4 },
  { name: 'Canceled', category: 'canceled', color: '#ef4444', weight: 1 },
];
const LABELS = [
  ['bug', '#ef4444'],
  ['feature', '#3b82f6'],
  ['chore', '#a3a3a3'],
  ['design', '#ec4899'],
];
const VERBS = ['Fix', 'Add', 'Refactor', 'Document', 'Test', 'Design', 'Migrate', 'Review', 'Remove', 'Speed up'];
const NOUNS = [
  'login form',
  'billing page',
  'search index',
  'onboarding flow',
  'API rate limits',
  'export to CSV',
  'dark mode',
  'audit log',
  'email templates',
  'settings page',
  'error tracking',
  'push notifications',
];

/** mulberry32: a small seeded PRNG, so the seed data is the same on every run. */
function prng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = prng(2026);
const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)];
const weighted = <T extends { weight: number }>(items: readonly T[]) => {
  let roll = random() * items.reduce((sum, item) => sum + item.weight, 0);
  return items.find((item) => (roll -= item.weight) < 0) ?? items[0];
};

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const { rows: existing } = await client.query('select 1 from organizations limit 1');
if (existing.length > 0) {
  await client.end();
  throw new Error('The database already has data. Run `pnpm db:reset` first.');
}

// Each user gets their own salt, so the six hashes differ although the password is the same.
const passwordHashes = await Promise.all(Object.values(USERS).map(() => hashPassword(DEV_PASSWORD)));

try {
  await client.query('begin');
  for (const [i, user] of Object.values(USERS).entries()) {
    await client.query('insert into users (id, email, name, password_hash) values ($1, $2, $3, $4)', [
      user.id,
      emailOf(user),
      user.name,
      passwordHashes[i],
    ]);
  }

  let taskCount = 0;
  for (const org of ORGS) {
    const {
      rows: [{ id: orgId }],
    } = await client.query<{ id: string }>('insert into organizations (name, slug) values ($1, $2) returning id', [
      org.name,
      org.slug,
    ]);
    await client.query(
      'insert into organization_settings (organization_id, timezone, default_statuses) values ($1, $2, $3)',
      [orgId, org.timezone, JSON.stringify(STATUSES.map(({ name, category, color }) => ({ name, category, color })))],
    );
    const memberIds = Object.keys(org.members).map((key) => USERS[key as UserKey].id);
    // Creators and assignees: everyone but viewers. pick() draws one random number whatever
    // the list's length, so the rest of the generated data is the same as with every member.
    const writerIds = Object.entries(org.members)
      .filter(([, role]) => role !== 'viewer')
      .map(([key]) => USERS[key as UserKey].id);
    for (const [key, role] of Object.entries(org.members)) {
      await client.query('insert into organization_members (organization_id, user_id, role) values ($1, $2, $3)', [
        orgId,
        USERS[key as UserKey].id,
        role,
      ]);
    }
    const labelIds: string[] = [];
    for (const [name, color] of LABELS) {
      const { rows } = await client.query<{ id: string }>(
        'insert into labels (organization_id, name, color) values ($1, $2, $3) returning id',
        [orgId, name, color],
      );
      labelIds.push(rows[0].id);
    }
    const owner = memberIds[0];

    for (const project of org.projects) {
      const {
        rows: [{ id: projectId }],
      } = await client.query<{ id: string }>(
        `insert into projects (organization_id, name, created_by_id, archived_at)
         values ($1, $2, $3, case when $4 then now() end) returning id`,
        [orgId, project.name, owner, project.archived ?? false],
      );
      const statusIds = new Map<(typeof STATUSES)[number], string>();
      for (const [position, status] of STATUSES.entries()) {
        const { rows } = await client.query<{ id: string }>(
          `insert into project_statuses (organization_id, project_id, name, category, color, position)
           values ($1, $2, $3, $4, $5, $6) returning id`,
          [orgId, projectId, status.name, status.category, status.color, position],
        );
        statusIds.set(status, rows[0].id);
      }

      for (let i = 0; i < project.tasks; i++) {
        const status = weighted(STATUSES);
        const deleted = random() < 0.03;
        const {
          rows: [{ id: taskId }],
        } = await client.query<{ id: string }>(
          `insert into tasks (organization_id, project_id, status_id, creator_id, assignee_id, title, priority,
                              due_date, deleted_at, deleted_by_id)
           values ($1, $2, $3, $4, $5, $6, $7,
                   (now() at time zone $8)::date + $9::int,
                   case when $10 then now() end, case when $10 then $4::uuid end)
           returning id`,
          [
            orgId,
            projectId,
            statusIds.get(status),
            pick(writerIds),
            random() < 0.15 ? null : pick(writerIds),
            `${pick(VERBS)} ${pick(NOUNS)}`,
            Math.floor(random() * 5),
            org.timezone,
            random() < 0.25 ? null : Math.floor(random() * 50) - 20, // 20 days ago to 29 days ahead
            deleted,
          ],
        );
        for (const labelId of labelIds.filter(() => random() < 0.3)) {
          await client.query('insert into task_labels (organization_id, task_id, label_id) values ($1, $2, $3)', [
            orgId,
            taskId,
            labelId,
          ]);
        }
        taskCount++;
      }
    }
  }
  await client.query('commit');

  console.log(`Seeded ${ORGS.length} organizations and ${taskCount} tasks. Log in with password ${DEV_PASSWORD} as:`);
  for (const [key, user] of Object.entries(USERS)) {
    const roles = ORGS.filter((org) => key in org.members).map((org) => `${org.name} ${org.members[key]}`);
    console.log(`  ${emailOf(user).padEnd(18)} ${user.name.padEnd(14)} ${roles.join(', ')}`);
  }
} catch (error) {
  await client.query('rollback');
  throw error;
} finally {
  await client.end();
}
