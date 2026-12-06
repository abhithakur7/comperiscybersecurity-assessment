/**
 * Resolvers for api/schema.graphql.
 *
 * Where the work happens:
 * - Authorization: every way in is scoped to the caller's organizations. Query.project and
 *   Query.task return null outside them; task lists and counts add the organization
 *   condition inside the SQL (tasks.ts); User.assignedTasks and User.memberships apply R2.
 * - Batching: object fields on a task (project, assignee, creator, labels) go through the
 *   request's DataLoaders (loaders.ts); status and isOverdue arrive with the task row.
 * - Mutations: the task mutations are in mutations.ts, with their own authorization steps.
 */
import { eq } from 'drizzle-orm';
import { GraphQLError, GraphQLScalarType, Kind, type ConstValueNode } from 'graphql';
import { tasks, type projects } from '../../db/schema.ts';
import { uuidArg, type Context } from './context.ts';
import { mutations } from './mutations.ts';
import { findTask, taskCounts, taskPage, type TaskFilter, type TaskRow } from './tasks.ts';

type UserRow = { id: string; name: string; avatarUrl: string | null };
type OrganizationRow = { id: string };
type ProjectRow = typeof projects.$inferSelect;
type MembershipRow = { organizationId: string; userId: string };
type AssigneeCountRow = { assigneeId: string | null; count: number };
type PageArgs = { filter?: TaskFilter | null; first: number; after?: string | null };

// ---------------------------------------------------------------------------
// Scalars and enums
// ---------------------------------------------------------------------------

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD and a real day: the round trip through Date rejects 2026-02-30. */
function coerceDate(value: unknown): string {
  const parsed = typeof value === 'string' && DATE.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new GraphQLError(`Date must be a calendar date as YYYY-MM-DD, got ${JSON.stringify(value)}.`);
  }
  return value as string;
}

// graphql 17 names: coerce* replaces the deprecated serialize/parseValue/parseLiteral.
const DateScalar = new GraphQLScalarType<string, string>({
  name: 'Date',
  coerceOutputValue: (value) => String(value), // Postgres `date` arrives as a string (mode: 'string')
  coerceInputValue: coerceDate,
  coerceInputLiteral: (node: ConstValueNode) => coerceDate(node.kind === Kind.STRING ? node.value : undefined),
});

const DateTimeScalar = new GraphQLScalarType<Date, string>({
  name: 'DateTime',
  coerceOutputValue: (value) => (value instanceof Date ? value.toISOString() : String(value)),
});

/** GraphQL enum names to the values stored in Postgres. */
const enums = {
  Role: { OWNER: 'owner', ADMIN: 'admin', MEMBER: 'member', VIEWER: 'viewer' },
  StatusCategory: {
    BACKLOG: 'backlog',
    UNSTARTED: 'unstarted',
    STARTED: 'started',
    COMPLETED: 'completed',
    CANCELED: 'canceled',
  },
  Priority: { NONE: 0, LOW: 1, MEDIUM: 2, HIGH: 3, URGENT: 4 },
};
const PRIORITIES = Object.values(enums.Priority);

// ---------------------------------------------------------------------------
// Resolvers
// ---------------------------------------------------------------------------

export const resolvers = {
  Date: DateScalar,
  DateTime: DateTimeScalar,
  ...enums,

  Query: {
    // The context primed this user, so it costs no query.
    viewer: (_: unknown, __: unknown, ctx: Context) => ctx.loaders.user.load(ctx.viewerId),

    project: async (_: unknown, { id }: { id: string }, ctx: Context) => {
      const project = await ctx.loaders.project.load(uuidArg(id, 'id'));
      // Outside the caller's organizations: null, exactly as if it didn't exist.
      return project && ctx.roles.has(project.organizationId) ? project : null;
    },

    task: (_: unknown, { id }: { id: string }, ctx: Context) => findTask(ctx.db, ctx.orgIds, uuidArg(id, 'id')),
  },

  Mutation: mutations,

  User: {
    // R2: limited to organizations the caller shares (loaders.ts).
    memberships: (user: UserRow, _: unknown, ctx: Context) => ctx.loaders.membershipsByUser.load(user.id),

    /**
     * R2 (docs/migration-0001.md §3, critique S1). The tasks are this user's, but the
     * organizations are always the caller's: reaching a user through a shared organization
     * must not list their tasks in another one. That holds when the user is the caller too.
     */
    assignedTasks: (user: UserRow, args: PageArgs & { organizationId?: string | null }, ctx: Context) => {
      let orgIds = ctx.orgIds;
      if (args.organizationId != null) {
        const orgId = uuidArg(args.organizationId, 'organizationId');
        // Not one of the caller's: no tasks, and no hint whether the organization exists.
        orgIds = ctx.roles.has(orgId) ? [orgId] : [];
      }
      return taskPage(ctx.db, orgIds, eq(tasks.assigneeId, user.id), args);
    },
  },

  Organization: {
    viewerRole: (org: OrganizationRow, _: unknown, ctx: Context) => ctx.roles.get(org.id),
    projects: async (org: OrganizationRow, args: { includeArchived: boolean }, ctx: Context) =>
      (await ctx.loaders.projectsByOrganization.load(org.id)).filter(
        (project) => args.includeArchived || project.archivedAt === null,
      ),
  },

  OrganizationMember: {
    organization: (member: MembershipRow, _: unknown, ctx: Context) =>
      ctx.loaders.organization.load(member.organizationId),
    user: (member: MembershipRow, _: unknown, ctx: Context) => ctx.loaders.user.load(member.userId),
  },

  Project: {
    organization: (project: ProjectRow, _: unknown, ctx: Context) =>
      ctx.loaders.organization.load(project.organizationId),
    statuses: (project: ProjectRow, _: unknown, ctx: Context) => ctx.loaders.statusesByProject.load(project.id),
    tasks: (project: ProjectRow, args: PageArgs, ctx: Context) =>
      taskPage(ctx.db, ctx.orgIds, eq(tasks.projectId, project.id), args),

    /** One aggregate query (tasks.ts), then zero-filled so every column and priority shows. */
    taskSummary: async (project: ProjectRow, args: { filter?: TaskFilter | null }, ctx: Context) => {
      const [counts, statuses] = await Promise.all([
        taskCounts(ctx.db, ctx.orgIds, project.id, args.filter),
        ctx.loaders.statusesByProject.load(project.id),
      ]);
      return {
        total: counts.total,
        overdue: counts.overdue,
        byStatus: statuses.map((status) => ({ status, count: counts.byStatus.get(status.id) ?? 0 })),
        byPriority: PRIORITIES.map((priority) => ({ priority, count: counts.byPriority.get(priority) ?? 0 })),
        byAssignee: counts.byAssignee,
      };
    },
  },

  AssigneeCount: {
    assignee: (row: AssigneeCountRow, _: unknown, ctx: Context) =>
      row.assigneeId ? ctx.loaders.user.load(row.assigneeId) : null,
  },

  // Task.status, Task.isOverdue and Task.deletedAt need no resolver: they are columns of the task row.
  Task: {
    project: (task: TaskRow, _: unknown, ctx: Context) => ctx.loaders.project.load(task.projectId),
    assignee: (task: TaskRow, _: unknown, ctx: Context) =>
      task.assigneeId ? ctx.loaders.user.load(task.assigneeId) : null,
    creator: (task: TaskRow, _: unknown, ctx: Context) => ctx.loaders.user.load(task.creatorId),
    labels: (task: TaskRow, _: unknown, ctx: Context) => ctx.loaders.labelsByTask.load(task.id),
    deletedBy: (task: TaskRow, _: unknown, ctx: Context) =>
      task.deletedById ? ctx.loaders.user.load(task.deletedById) : null,
  },
};
