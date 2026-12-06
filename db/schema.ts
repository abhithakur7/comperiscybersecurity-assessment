/**
 * Task 1.1: data model v1 (Drizzle ORM, PostgreSQL 18).
 *
 * `drizzle-kit generate` turns this file into db/migrations/0000_v1_schema.sql,
 * which is the SQL deliverable. Column names are snake_case in SQL (see `casing`
 * in drizzle.config.ts).
 *
 * Multi-tenancy: every tenant-owned table carries `organization_id`, and child
 * tables reference their parent through composite foreign keys that include it.
 * Postgres therefore rejects any row that points at another organization's data
 * (a task in org A cannot use a project, status, label or assignee from org B).
 * Which rows a user may *see* is enforced by the API (membership + role checks).
 *
 * Deletion model: tasks are soft-deleted (`deleted_at`) and can be restored, and
 * activity history is never cascaded away. Projects are archived, not deleted.
 * Removing a member, or deleting an organization, first unassigns the affected
 * tasks in the same transaction (see tasks_assignee_fk below).
 */
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

// ---------------------------------------------------------------------------
// Value sets. Stored as text/smallint + CHECK (easier to evolve than PG enums).
// ---------------------------------------------------------------------------

export const ROLES = ['owner', 'admin', 'member', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

/** Every custom status maps to one fixed category; "done" and "overdue" logic uses the category, never the status name. */
export const STATUS_CATEGORIES = ['backlog', 'unstarted', 'started', 'completed', 'canceled'] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

/** 0 = none, 1 = low, 2 = medium, 3 = high, 4 = urgent. Numeric so it sorts naturally. */
export const PRIORITY_MIN = 0;
export const PRIORITY_MAX = 4;

export const ACTIVITY_ACTIONS = ['created', 'updated', 'commented', 'deleted', 'restored'] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

/** Renders `col in ('a', 'b', ...)` for CHECK constraints. Values are compile-time constants, never user input. */
const isOneOf = (column: AnyPgColumn, values: readonly string[]): SQL =>
  sql`${column} in (${sql.raw(values.map((v) => `'${v}'`).join(', '))})`;

// ---------------------------------------------------------------------------
// Column helpers
// ---------------------------------------------------------------------------

/** Time-ordered UUIDs (PG18 built-in): good B-tree locality and usable as a pagination tiebreaker. */
const id = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
/** Kept current by Drizzle on every update made through the ORM. */
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ---------------------------------------------------------------------------
// Users & organizations
// ---------------------------------------------------------------------------

/** Global identity. A user can belong to many organizations. */
export const users = pgTable(
  'users',
  {
    id: id(),
    email: text().notNull(),
    name: text().notNull(),
    avatarUrl: text(),
    /** Migration 0002 (login). scrypt, in the format db/password.ts writes. Null: the user can't log in. */
    passwordHash: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('users_email_lower_key').on(sql`lower(${t.email})`)],
);

/**
 * Migration 0002 (login, beyond the brief: docs/ASSUMPTIONS.md #13). One row per logged-in
 * browser. Global like users, not per organization. `id` is the SHA-256 of the token in the
 * session cookie, so a copy of this table can't be turned back into cookies.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    /** Fixed at login; using the session doesn't extend it. */
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)], // a user's sessions: cleanup at login, cascade on delete
);

/** The tenant. "Workspace" in the brief means the same thing (see docs/ASSUMPTIONS.md). */
export const organizations = pgTable('organizations', {
  id: id(),
  name: text().notNull(),
  slug: text().notNull().unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export type DefaultStatusTemplate = { name: string; category: StatusCategory; color: string }[];

/** Workspace-level settings, one row per organization. */
export const organizationSettings = pgTable(
  'organization_settings',
  {
    organizationId: uuid()
      .primaryKey()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    /** IANA zone; "today" for overdue checks is computed in this zone. */
    timezone: text().notNull().default('UTC'),
    defaultTaskPriority: smallint().notNull().default(0),
    membersCanCreateProjects: boolean().notNull().default(true),
    /** Statuses copied into every new project (each project can then customize its own). */
    defaultStatuses: jsonb()
      .$type<DefaultStatusTemplate>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'organization_settings_default_priority_check',
      sql`${t.defaultTaskPriority} between ${sql.raw(String(PRIORITY_MIN))} and ${sql.raw(String(PRIORITY_MAX))}`,
    ),
  ],
);

/** Membership + role (RBAC is per organization). */
export const organizationMembers = pgTable(
  'organization_members',
  {
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    role: text().$type<Role>().notNull(), // at least one 'owner' per org: trigger in migration 0001
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.userId] }),
    index('organization_members_user_idx').on(t.userId), // "which orgs am I in?"
    check('organization_members_role_check', isOneOf(t.role, ROLES)),
  ],
);

// ---------------------------------------------------------------------------
// Projects, statuses, labels
// ---------------------------------------------------------------------------

export const projects = pgTable(
  'projects',
  {
    id: id(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    description: text(),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    /** Projects are archived, not deleted. */
    archivedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Target for org-scoped composite foreign keys from child tables.
    unique('projects_org_id_key').on(t.organizationId, t.id),
  ],
);

/** Customizable statuses per project (the board's columns). */
export const projectStatuses = pgTable(
  'project_statuses',
  {
    id: id(),
    organizationId: uuid().notNull(),
    projectId: uuid().notNull(),
    name: text().notNull(),
    category: text().$type<StatusCategory>().notNull(),
    color: text().notNull().default('#6b7280'),
    /** Column order on the board. */
    position: integer().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: 'project_statuses_project_fk',
      columns: [t.organizationId, t.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('cascade'),
    // Target for tasks' (project_id, status_id) FK: a task can only use its own project's statuses.
    unique('project_statuses_project_id_key').on(t.projectId, t.id),
    uniqueIndex('project_statuses_project_name_lower_key').on(t.projectId, sql`lower(${t.name})`),
    index('project_statuses_project_category_idx').on(t.projectId, t.category),
    check('project_statuses_category_check', isOneOf(t.category, STATUS_CATEGORIES)),
  ],
);

/** Labels are organization-wide, shared by all projects. */
export const labels = pgTable(
  'labels',
  {
    id: id(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    color: text().notNull().default('#6b7280'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('labels_org_id_key').on(t.organizationId, t.id),
    uniqueIndex('labels_org_name_lower_key').on(t.organizationId, sql`lower(${t.name})`),
  ],
);

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export const tasks = pgTable(
  'tasks',
  {
    id: id(),
    organizationId: uuid().notNull(),
    projectId: uuid().notNull(),
    statusId: uuid().notNull(),
    /** One assignee per task; must be a member of the task's organization. */
    assigneeId: uuid(),
    creatorId: uuid()
      .notNull()
      .references(() => users.id),
    title: text().notNull(),
    description: text(),
    priority: smallint().notNull().default(0),
    /** Calendar date (no time). Overdue = before "today" in the org's timezone and status category not completed/canceled. */
    dueDate: date({ mode: 'string' }),
    /** Soft delete: set to hide the task, cleared to restore it. */
    deletedAt: timestamp({ withTimezone: true }),
    deletedById: uuid().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: 'tasks_project_fk',
      columns: [t.organizationId, t.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('cascade'),
    // No action: a status can't be deleted while tasks use it (the API moves them first).
    foreignKey({
      name: 'tasks_status_fk',
      columns: [t.projectId, t.statusId],
      foreignColumns: [projectStatuses.projectId, projectStatuses.id],
    }),
    // No action: removing a member who still has tasks fails, so the API unassigns
    // their tasks in the same transaction. Drizzle's onDelete has no column list, so
    // Postgres's `SET NULL (assignee_id)` isn't available, and a plain SET NULL would
    // also null the NOT NULL organization_id. The same applies to deleting a whole
    // organization: the member cascade is checked before the task cascade runs, so the
    // org's tasks must be unassigned first, in the same transaction.
    foreignKey({
      name: 'tasks_assignee_fk',
      columns: [t.organizationId, t.assigneeId],
      foreignColumns: [organizationMembers.organizationId, organizationMembers.userId],
    }),
    unique('tasks_org_id_key').on(t.organizationId, t.id),
    // Board: a project's live tasks, grouped by status. `id` last so one column's page
    // in id order is a single index range (migration 0001, critique P2).
    index('tasks_project_status_id_idx')
      .on(t.projectId, t.statusId, t.id)
      .where(sql`${t.deletedAt} is null`),
    // "My overdue tasks across projects": assignee + due date over live tasks.
    index('tasks_assignee_due_idx')
      .on(t.assigneeId, t.dueDate)
      .where(sql`${t.deletedAt} is null`),
    check(
      'tasks_priority_check',
      sql`${t.priority} between ${sql.raw(String(PRIORITY_MIN))} and ${sql.raw(String(PRIORITY_MAX))}`,
    ),
    // deleted_at and deleted_by_id are set and cleared together.
    check('tasks_deleted_consistency_check', sql`(${t.deletedAt} is null) = (${t.deletedById} is null)`),
  ],
);

export const taskLabels = pgTable(
  'task_labels',
  {
    organizationId: uuid().notNull(),
    taskId: uuid().notNull(),
    labelId: uuid().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.taskId, t.labelId] }),
    foreignKey({
      name: 'task_labels_task_fk',
      columns: [t.organizationId, t.taskId],
      foreignColumns: [tasks.organizationId, tasks.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'task_labels_label_fk',
      columns: [t.organizationId, t.labelId],
      foreignColumns: [labels.organizationId, labels.id],
    }).onDelete('cascade'),
    index('task_labels_label_idx').on(t.labelId),
  ],
);

export const taskComments = pgTable(
  'task_comments',
  {
    id: id(),
    organizationId: uuid().notNull(),
    taskId: uuid().notNull(),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    body: text().notNull(),
    /** Soft delete, so the thread keeps its shape ("comment deleted"). */
    deletedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: 'task_comments_task_fk',
      columns: [t.organizationId, t.taskId],
      foreignColumns: [tasks.organizationId, tasks.id],
    }).onDelete('cascade'),
    index('task_comments_task_created_idx').on(t.taskId, t.createdAt),
  ],
);

/**
 * Append-only activity history: who changed what, when. Written by the API in the
 * same transaction as the change. The task FK has no cascade, so history can't be
 * deleted along with a task (tasks are soft-deleted anyway); it only goes away if
 * the whole organization is deleted.
 */
export const taskActivities = pgTable(
  'task_activities',
  {
    id: id(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    taskId: uuid().notNull(),
    /** Null for system-initiated changes. */
    actorId: uuid().references(() => users.id),
    action: text().$type<ActivityAction>().notNull(),
    /** For `updated`: which field changed (e.g. "status", "assignee", "dueDate"). */
    field: text(),
    oldValue: jsonb(),
    newValue: jsonb(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: 'task_activities_task_fk',
      columns: [t.organizationId, t.taskId],
      foreignColumns: [tasks.organizationId, tasks.id],
    }),
    index('task_activities_task_created_idx').on(t.taskId, t.createdAt),
    check('task_activities_action_check', isOneOf(t.action, ACTIVITY_ACTIONS)),
  ],
);
