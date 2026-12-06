/**
 * The task mutations, as part1/schema.graphql designs them. They go beyond the brief
 * (docs/ASSUMPTIONS.md #11). Each one runs in a single transaction:
 *
 * 1. Find the task (for createTask, the project) in the caller's organizations, locked.
 *    Anything else is NOT_FOUND, the same answer as for an id that doesn't exist.
 * 2. Check the caller's role in that organization (@requiresRole): FORBIDDEN below it.
 * 3. Check every id the input names, so a wrong one is BAD_USER_INPUT and not a
 *    foreign-key failure the client would only see as "Unexpected error."
 * 4. Write the change and its task_activities rows. A refused or failed mutation writes
 *    neither, so the history can't miss a change or record one that didn't happen.
 */
import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  labels,
  organizationMembers,
  organizationSettings,
  projectStatuses,
  projects,
  taskActivities,
  taskLabels,
  tasks,
  type ActivityAction,
} from '../../db/schema.ts';
import type { Queryable } from './app.ts';
import { badInput, notFound, requireRole, roleAtLeast, uuidArg, type Context } from './context.ts';
import { lockTask, writtenTask, type TaskRow } from './tasks.ts';

/** The inputs as the resolvers receive them: Priority is already 0-4 (resolvers.ts). */
type CreateTaskInput = {
  projectId: string;
  title: string;
  description?: string | null;
  statusId?: string | null;
  assigneeId?: string | null;
  priority?: number | null;
  dueDate?: string | null;
  labelIds?: readonly string[] | null;
};

/** A field that is absent is left unchanged; one that is present but null clears it. */
type UpdateTaskInput = Partial<Omit<CreateTaskInput, 'projectId' | 'title'>> & { title?: string | null };

type Activity = { action: ActivityAction; field?: string; oldValue?: unknown; newValue?: unknown };

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

function title(value: string | null | undefined): string {
  const trimmed = value?.trim();
  if (!trimmed) throw badInput('title must not be empty');
  return trimmed;
}

async function checkStatus(tx: Queryable, projectId: string, statusId: string): Promise<string> {
  const id = uuidArg(statusId, 'statusId');
  const [row] = await tx
    .select({ id: projectStatuses.id })
    .from(projectStatuses)
    .where(and(eq(projectStatuses.projectId, projectId), eq(projectStatuses.id, id)));
  if (!row) throw badInput("statusId is not one of the project's statuses");
  return id;
}

/**
 * Null stays null (unassigned). Anyone else must be MEMBER or above in the task's
 * organization: a viewer can't work on a task, so can't be assigned one. The foreign key
 * only checks membership, so this rule lives here. It applies when a task is assigned;
 * tasks assigned before it (or to someone later demoted) keep their assignee.
 */
async function checkAssignee(tx: Queryable, organizationId: string, assigneeId: string | null): Promise<string | null> {
  if (assigneeId === null) return null;
  const id = uuidArg(assigneeId, 'assigneeId');
  const [row] = await tx
    .select({ role: organizationMembers.role })
    .from(organizationMembers)
    .where(and(eq(organizationMembers.organizationId, organizationId), eq(organizationMembers.userId, id)));
  if (!row) throw badInput("assigneeId is not a member of the task's organization");
  if (!roleAtLeast(row.role, 'member')) throw badInput("assigneeId is a viewer, and viewers can't be assigned tasks");
  return id;
}

/** The label ids, deduplicated and sorted (the order activity rows record them in). */
async function checkLabels(tx: Queryable, organizationId: string, labelIds: readonly string[]): Promise<string[]> {
  const ids = [...new Set(labelIds.map((id) => uuidArg(id, 'labelIds')))].sort();
  if (ids.length === 0) return ids;
  const rows = await tx
    .select({ id: labels.id })
    .from(labels)
    .where(and(eq(labels.organizationId, organizationId), inArray(labels.id, ids)));
  if (rows.length !== ids.length) throw badInput("labelIds must all be labels of the task's organization");
  return ids;
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

async function log(tx: Queryable, task: { id: string; organizationId: string }, ctx: Context, rows: Activity[]) {
  if (rows.length === 0) return;
  await tx.insert(taskActivities).values(
    rows.map((row) => ({
      organizationId: task.organizationId,
      taskId: task.id,
      actorId: ctx.viewerId,
      action: row.action,
      field: row.field ?? null,
      oldValue: row.oldValue ?? null,
      newValue: row.newValue ?? null,
    })),
  );
}

async function labelIdsOf(tx: Queryable, taskId: string): Promise<string[]> {
  const rows = await tx
    .select({ id: taskLabels.labelId })
    .from(taskLabels)
    .where(eq(taskLabels.taskId, taskId))
    .orderBy(asc(taskLabels.labelId));
  return rows.map((row) => row.id);
}

/** A live task the caller can change (MEMBER and up), locked; NOT_FOUND otherwise. */
async function liveTaskToChange(tx: Queryable, ctx: Context, id: string) {
  const task = await lockTask(tx, ctx.orgIds, uuidArg(id, 'id'));
  // Queries never show a soft-deleted task, so to every mutation but restoreTask it doesn't exist.
  if (!task || task.deletedAt) throw notFound('Task');
  requireRole(ctx, task.organizationId, 'member');
  return task;
}

// ---------------------------------------------------------------------------
// Resolvers
// ---------------------------------------------------------------------------

export const mutations = {
  createTask: (_: unknown, { input }: { input: CreateTaskInput }, ctx: Context): Promise<TaskRow> =>
    ctx.db.transaction(async (tx) => {
      const [project] = await tx
        .select({ id: projects.id, organizationId: projects.organizationId })
        .from(projects)
        .where(
          and(
            inArray(projects.organizationId, [...ctx.orgIds]),
            eq(projects.id, uuidArg(input.projectId, 'projectId')),
          ),
        );
      if (!project) throw notFound('Project');
      requireRole(ctx, project.organizationId, 'member');

      // Defaults (part1/schema.graphql): the first column and the organization's default
      // priority. An organization without a settings row gets NONE, the column default.
      let statusId: string;
      if (input.statusId != null) {
        statusId = await checkStatus(tx, project.id, input.statusId);
      } else {
        const [first] = await tx
          .select({ id: projectStatuses.id })
          .from(projectStatuses)
          .where(eq(projectStatuses.projectId, project.id))
          .orderBy(asc(projectStatuses.position), asc(projectStatuses.id))
          .limit(1);
        if (!first) throw badInput('the project has no statuses');
        statusId = first.id;
      }
      let priority = input.priority;
      if (priority == null) {
        const [settings] = await tx
          .select({ priority: organizationSettings.defaultTaskPriority })
          .from(organizationSettings)
          .where(eq(organizationSettings.organizationId, project.organizationId));
        priority = settings?.priority ?? 0;
      }
      const values = {
        organizationId: project.organizationId,
        projectId: project.id,
        statusId,
        creatorId: ctx.viewerId,
        assigneeId: await checkAssignee(tx, project.organizationId, input.assigneeId ?? null),
        title: title(input.title),
        description: input.description ?? null,
        priority,
        dueDate: input.dueDate ?? null,
      };
      const labelIds = await checkLabels(tx, project.organizationId, input.labelIds ?? []);

      const [task] = await tx
        .insert(tasks)
        .values(values)
        .returning({ id: tasks.id, organizationId: tasks.organizationId });
      if (labelIds.length > 0) {
        await tx
          .insert(taskLabels)
          .values(labelIds.map((labelId) => ({ organizationId: task.organizationId, taskId: task.id, labelId })));
      }
      // The row itself holds the starting values; later UPDATED rows carry each old value.
      await log(tx, task, ctx, [{ action: 'created' }]);
      return writtenTask(tx, ctx.orgIds, task.id);
    }),

  /**
   * Changes the fields present in the input, and writes one UPDATED row for each field whose
   * value actually changes (a field set to its current value is no change). The field names
   * are the GraphQL ones; the values are as stored: ids, priority 0-4, YYYY-MM-DD dates and
   * sorted label ids. An update that changes nothing writes nothing.
   * Moving a card to another column is this mutation with only statusId.
   */
  updateTask: (_: unknown, { id, input }: { id: string; input: UpdateTaskInput }, ctx: Context): Promise<TaskRow> =>
    ctx.db.transaction(async (tx) => {
      const task = await liveTaskToChange(tx, ctx, id);
      const set: Partial<typeof tasks.$inferInsert> = {};
      const changes: Activity[] = [];
      const change = <K extends keyof typeof task>(field: string, column: K, value: (typeof task)[K]) => {
        if (value === task[column]) return;
        set[column as keyof typeof set] = value as never;
        changes.push({ action: 'updated', field, oldValue: task[column], newValue: value });
      };

      // Absent fields (undefined) are left alone. Title, status and priority can't be null.
      if (input.title !== undefined) change('title', 'title', title(input.title));
      if (input.description !== undefined) change('description', 'description', input.description);
      if (input.statusId !== undefined) {
        if (input.statusId === null) throw badInput('statusId cannot be null');
        change('status', 'statusId', await checkStatus(tx, task.projectId, input.statusId));
      }
      if (input.assigneeId !== undefined) {
        // Only a new assignee is checked, so a task keeps one who has since become a viewer.
        const assigneeId = input.assigneeId === null ? null : uuidArg(input.assigneeId, 'assigneeId');
        if (assigneeId !== task.assigneeId) {
          change('assignee', 'assigneeId', await checkAssignee(tx, task.organizationId, assigneeId));
        }
      }
      if (input.priority !== undefined) {
        if (input.priority === null) throw badInput('priority cannot be null');
        change('priority', 'priority', input.priority);
      }
      if (input.dueDate !== undefined) change('dueDate', 'dueDate', input.dueDate);

      // Labels live in task_labels; null clears them, like an empty list.
      if (input.labelIds !== undefined) {
        const next = await checkLabels(tx, task.organizationId, input.labelIds ?? []);
        const current = await labelIdsOf(tx, task.id);
        if (next.join() !== current.join()) {
          const removed = current.filter((labelId) => !next.includes(labelId));
          const added = next.filter((labelId) => !current.includes(labelId));
          if (removed.length > 0) {
            await tx
              .delete(taskLabels)
              .where(and(eq(taskLabels.taskId, task.id), inArray(taskLabels.labelId, removed)));
          }
          if (added.length > 0) {
            await tx
              .insert(taskLabels)
              .values(added.map((labelId) => ({ organizationId: task.organizationId, taskId: task.id, labelId })));
          }
          // The labels field reads through this request's loader, which may still hold the old
          // labels from an earlier field of the same request.
          ctx.loaders.labelsByTask.clear(task.id);
          changes.push({ action: 'updated', field: 'labels', oldValue: current, newValue: next });
        }
      }

      if (changes.length > 0) {
        // Set explicitly so a change to labels alone still moves updatedAt.
        await tx
          .update(tasks)
          .set({ ...set, updatedAt: new Date() })
          .where(eq(tasks.id, task.id));
        await log(tx, task, ctx, changes);
      }
      return writtenTask(tx, ctx.orgIds, task.id);
    }),

  /** Soft delete: queries stop returning the task, and its row and history stay. */
  deleteTask: (_: unknown, { id }: { id: string }, ctx: Context): Promise<TaskRow> =>
    ctx.db.transaction(async (tx) => {
      const task = await liveTaskToChange(tx, ctx, id);
      await tx.update(tasks).set({ deletedAt: new Date(), deletedById: ctx.viewerId }).where(eq(tasks.id, task.id));
      await log(tx, task, ctx, [{ action: 'deleted' }]);
      return writtenTask(tx, ctx.orgIds, task.id);
    }),

  /** Undoes deleteTask. ADMIN and up, so a restore is a deliberate act. */
  restoreTask: (_: unknown, { id }: { id: string }, ctx: Context): Promise<TaskRow> =>
    ctx.db.transaction(async (tx) => {
      const task = await lockTask(tx, ctx.orgIds, uuidArg(id, 'id'));
      if (!task) throw notFound('Task');
      requireRole(ctx, task.organizationId, 'admin');
      if (!task.deletedAt) throw badInput('the task is not deleted');
      await tx.update(tasks).set({ deletedAt: null, deletedById: null }).where(eq(tasks.id, task.id));
      await log(tx, task, ctx, [{ action: 'restored' }]);
      return writtenTask(tx, ctx.orgIds, task.id);
    }),
};
