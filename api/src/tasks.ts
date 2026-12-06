/**
 * Every task read goes through this file: the page query, the single-task lookup and the
 * summary. They share one scope, one filter and one overdue rule, so a list, its counts
 * and a single task can't disagree, and no query can skip the tenant check. The two
 * lookups the mutations use (lockTask, writtenTask) are here too, with the same
 * organization condition.
 */
import { and, asc, eq, gt, gte, inArray, isNull, lte, not, or, sql, type SQL } from 'drizzle-orm';
import { organizationSettings, projectStatuses, tasks } from '../../db/schema.ts';
import type { Db, Queryable } from './app.ts';
import { badInput, uuidArg } from './context.ts';

export const PAGE_SIZE_MAX = 100;

/** TaskFilter as the resolvers receive it: Priority values are already 0-4 (see resolvers.ts). */
export type TaskFilter = {
  statusIds?: readonly string[] | null;
  assigneeIds?: readonly (string | null)[] | null;
  priorities?: readonly number[] | null;
  dueAfter?: string | null;
  dueBefore?: string | null;
  overdue?: boolean | null;
};

/**
 * Overdue: due before today in the organization's timezone, and the status category is
 * not finished (docs/ASSUMPTIONS.md, "Overdue"). Computed in SQL for the whole page, so
 * isOverdue costs no query per task (critique N1). An organization with no settings row
 * falls back to UTC, the column default, instead of losing its tasks to an inner join (C2).
 */
const isOverdue = sql<boolean>`coalesce(
  ${tasks.dueDate} < (now() at time zone coalesce(${organizationSettings.timezone}, 'UTC'))::date
  and ${projectStatuses.category} not in ('completed', 'canceled'),
  false)`;

/** The task row every resolver gets. The status comes along from the join, so Task.status needs no query either. */
const taskRow = {
  id: tasks.id,
  organizationId: tasks.organizationId,
  projectId: tasks.projectId,
  assigneeId: tasks.assigneeId,
  creatorId: tasks.creatorId,
  title: tasks.title,
  description: tasks.description,
  priority: tasks.priority,
  dueDate: tasks.dueDate,
  createdAt: tasks.createdAt,
  updatedAt: tasks.updatedAt,
  deletedAt: tasks.deletedAt,
  deletedById: tasks.deletedById,
  isOverdue,
  status: {
    id: projectStatuses.id,
    name: projectStatuses.name,
    category: projectStatuses.category,
    color: projectStatuses.color,
    position: projectStatuses.position,
  },
};

/** The joins isOverdue needs: the status (for its category) and the settings (for the timezone). */
const statusJoin = eq(projectStatuses.id, tasks.statusId);
const settingsJoin = eq(organizationSettings.organizationId, tasks.organizationId);

const selectTaskRows = (db: Queryable) =>
  db.select(taskRow).from(tasks).innerJoin(projectStatuses, statusJoin).leftJoin(organizationSettings, settingsJoin);

/**
 * The scope every task query starts from: live tasks in the caller's organizations only,
 * then narrowed by `where` (a project, an assignee or one id) and the filter. The
 * organization condition is here even where the caller already checked the project, so
 * a resolver that forgets its own check still can't read another tenant's tasks (S3).
 * An empty orgIds becomes `false` (Drizzle's inArray), so the query returns nothing.
 */
function scope(orgIds: readonly string[], where: SQL, filter?: TaskFilter | null): SQL | undefined {
  return and(inArray(tasks.organizationId, [...orgIds]), isNull(tasks.deletedAt), where, ...filterConditions(filter));
}

/** TaskFilter to SQL. Fields are ANDed; values in a list are ORed, so an empty list matches nothing. */
function filterConditions(filter?: TaskFilter | null): SQL[] {
  if (!filter) return [];
  const conditions: SQL[] = [];
  if (filter.statusIds) {
    conditions.push(
      inArray(
        tasks.statusId,
        filter.statusIds.map((id) => uuidArg(id, 'statusIds')),
      ),
    );
  }
  if (filter.assigneeIds) {
    const ids = filter.assigneeIds.filter((id) => id !== null).map((id) => uuidArg(id, 'assigneeIds'));
    const wantsUnassigned = ids.length < filter.assigneeIds.length; // the list held a null
    conditions.push(or(inArray(tasks.assigneeId, ids), wantsUnassigned ? isNull(tasks.assigneeId) : undefined)!);
  }
  if (filter.priorities) conditions.push(inArray(tasks.priority, [...filter.priorities]));
  if (filter.dueAfter) conditions.push(gte(tasks.dueDate, filter.dueAfter));
  if (filter.dueBefore) conditions.push(lte(tasks.dueDate, filter.dueBefore));
  if (filter.overdue != null) conditions.push(filter.overdue ? isOverdue : not(isOverdue));
  return conditions;
}

// ---------------------------------------------------------------------------
// Cursor pagination
// ---------------------------------------------------------------------------

/**
 * Keyset pagination on the task id. Ids are UUIDv7, so id order is creation order, and
 * migration 0001's (project_id, status_id, id) index serves a board column's pages as one
 * index range (critique P2). The cursor is the last id, wrapped so clients treat it as opaque.
 * A cursor only marks a position: the scope above still applies, so a forged one can't
 * reach other tasks.
 */
const CURSOR_PREFIX = 'task:';
const encodeCursor = (id: string) => Buffer.from(CURSOR_PREFIX + id).toString('base64url');

function decodeCursor(cursor: string): string {
  const raw = Buffer.from(cursor, 'base64url').toString('utf8');
  if (!raw.startsWith(CURSOR_PREFIX)) throw badInput('after is not a cursor from this API');
  return uuidArg(raw.slice(CURSOR_PREFIX.length), 'after');
}

export async function taskPage(
  db: Db,
  orgIds: readonly string[],
  where: SQL,
  args: { filter?: TaskFilter | null; first: number; after?: string | null },
) {
  const { filter, first, after } = args;
  if (!Number.isInteger(first) || first < 1 || first > PAGE_SIZE_MAX) {
    throw badInput(`first must be between 1 and ${PAGE_SIZE_MAX}`);
  }
  const afterId = after == null ? undefined : decodeCursor(after);
  // One row more than asked for tells us whether another page exists, without a count.
  const rows = await selectTaskRows(db)
    .where(scope(orgIds, and(where, afterId ? gt(tasks.id, afterId) : undefined)!, filter))
    .orderBy(asc(tasks.id))
    .limit(first + 1);
  const edges = rows.slice(0, first).map((node) => ({ cursor: encodeCursor(node.id), node }));
  return {
    edges,
    pageInfo: {
      hasNextPage: rows.length > first,
      hasPreviousPage: false,
      startCursor: edges[0]?.cursor ?? null,
      endCursor: edges.at(-1)?.cursor ?? null,
    },
  };
}

export type TaskRow = Awaited<ReturnType<typeof taskPage>>['edges'][number]['node'];

/** One live task, or null if it is missing, soft-deleted or outside the caller's organizations. */
export async function findTask(db: Db, orgIds: readonly string[], id: string): Promise<TaskRow | null> {
  const [row] = await selectTaskRows(db)
    .where(scope(orgIds, eq(tasks.id, id)))
    .limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------------------
// Lookups for the mutations (mutations.ts)
// ---------------------------------------------------------------------------

/**
 * The task a mutation is about to change, soft-deleted or not (the mutation decides what a
 * deleted one means), or null outside the caller's organizations. The row stays locked
 * until the transaction ends, so concurrent writes to one task queue up and each activity
 * row records the value it actually replaced.
 */
export async function lockTask(tx: Queryable, orgIds: readonly string[], id: string) {
  const [row] = await tx
    .select()
    .from(tasks)
    .where(and(inArray(tasks.organizationId, [...orgIds]), eq(tasks.id, id)))
    .for('update');
  return row ?? null;
}

/** A task as a mutation returns it, read inside the mutation's transaction: soft-deleted or not. */
export async function writtenTask(tx: Queryable, orgIds: readonly string[], id: string): Promise<TaskRow> {
  const [row] = await selectTaskRows(tx).where(and(inArray(tasks.organizationId, [...orgIds]), eq(tasks.id, id)));
  return row;
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

/**
 * Counts by status, by assignee and by priority, plus the total and the overdue count, in
 * one pass over the project's matching tasks: GROUPING SETS computes every grouping from the
 * same scan. grouping() returns a bitmask that tells the sets apart (a bit is 1 when that
 * column is not grouped); it also tells "unassigned" (assignee_id null in the assignee set)
 * apart from "not grouped by assignee".
 */
const SET = { byStatus: 0b011, byAssignee: 0b101, byPriority: 0b110, total: 0b111 } as const;

export async function taskCounts(db: Db, orgIds: readonly string[], projectId: string, filter?: TaskFilter | null) {
  const rows = await db
    .select({
      set: sql<number>`grouping(${tasks.statusId}, ${tasks.assigneeId}, ${tasks.priority})`.mapWith(Number),
      statusId: tasks.statusId,
      assigneeId: tasks.assigneeId,
      priority: tasks.priority,
      count: sql<number>`count(*)`.mapWith(Number),
      overdue: sql<number>`count(*) filter (where ${isOverdue})`.mapWith(Number),
    })
    .from(tasks)
    .innerJoin(projectStatuses, statusJoin)
    .leftJoin(organizationSettings, settingsJoin)
    .where(scope(orgIds, eq(tasks.projectId, projectId), filter))
    .groupBy(sql`grouping sets ((${tasks.statusId}), (${tasks.assigneeId}), (${tasks.priority}), ())`);

  const inSet = (set: number) => rows.filter((row) => row.set === set);
  const total = inSet(SET.total)[0];
  return {
    total: total?.count ?? 0,
    overdue: total?.overdue ?? 0,
    byStatus: new Map(inSet(SET.byStatus).map((row) => [row.statusId, row.count])),
    byPriority: new Map(inSet(SET.byPriority).map((row) => [row.priority, row.count])),
    byAssignee: inSet(SET.byAssignee)
      .map(({ assigneeId, count }) => ({ assigneeId, count }))
      // Most tasks first; ties in id order so the list is stable.
      .sort((a, b) => b.count - a.count || (a.assigneeId ?? '').localeCompare(b.assigneeId ?? '')),
  };
}
