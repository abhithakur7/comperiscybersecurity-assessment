/**
 * Request-scoped DataLoaders (critique N1). Resolvers for a whole page call load() one row
 * at a time; DataLoader collects those calls and runs one query per loader with
 * `where key in (...)`. A 50-task page therefore costs one users query for every assignee
 * and creator, and one labels query, instead of one of each per task.
 *
 * They are created per request (context.ts), so nothing is cached across callers.
 */
import DataLoader from 'dataloader';
import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  labels,
  organizationMembers,
  organizations,
  projectStatuses,
  projects,
  taskLabels,
  users,
} from '../../db/schema.ts';
import type { Db } from './app.ts';

/** DataLoader needs results in key order: one row (or null) per key. */
function oneEach<V extends { id: string }>(keys: readonly string[], rows: V[]): (V | null)[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return keys.map((key) => byId.get(key) ?? null);
}

/** DataLoader needs results in key order: a list per key, empty when there are no rows. */
function listEach<V>(keys: readonly string[], rows: V[], keyOf: (row: V) => string): V[][] {
  const groups = new Map<string, V[]>(keys.map((key) => [key, []]));
  for (const row of rows) groups.get(keyOf(row))?.push(row);
  return keys.map((key) => groups.get(key) ?? []);
}

/**
 * @param callerOrgIds the caller's organizations. Only membershipsByUser uses them; the
 *   other loaders are reached only from objects the resolvers have already scoped.
 */
export function createLoaders(db: Db, callerOrgIds: readonly string[]) {
  return {
    user: new DataLoader(async (ids: readonly string[]) =>
      oneEach(
        ids,
        await db
          .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
          .from(users)
          .where(inArray(users.id, [...ids])),
      ),
    ),

    organization: new DataLoader(async (ids: readonly string[]) =>
      oneEach(
        ids,
        await db
          .select({ id: organizations.id, name: organizations.name, slug: organizations.slug })
          .from(organizations)
          .where(inArray(organizations.id, [...ids])),
      ),
    ),

    project: new DataLoader(async (ids: readonly string[]) =>
      oneEach(
        ids,
        await db
          .select()
          .from(projects)
          .where(inArray(projects.id, [...ids])),
      ),
    ),

    /** All of an organization's projects, archived ones included (the resolver filters). */
    projectsByOrganization: new DataLoader(async (orgIds: readonly string[]) =>
      listEach(
        orgIds,
        await db
          .select()
          .from(projects)
          .where(inArray(projects.organizationId, [...orgIds]))
          .orderBy(asc(projects.name), asc(projects.id)),
        (project) => project.organizationId,
      ),
    ),

    /** Board columns, in display order. */
    statusesByProject: new DataLoader(async (projectIds: readonly string[]) =>
      listEach(
        projectIds,
        await db
          .select({
            projectId: projectStatuses.projectId,
            id: projectStatuses.id,
            name: projectStatuses.name,
            category: projectStatuses.category,
            color: projectStatuses.color,
            position: projectStatuses.position,
          })
          .from(projectStatuses)
          .where(inArray(projectStatuses.projectId, [...projectIds]))
          .orderBy(asc(projectStatuses.position), asc(projectStatuses.id)),
        (status) => status.projectId,
      ),
    ),

    labelsByTask: new DataLoader(async (taskIds: readonly string[]) =>
      listEach(
        taskIds,
        await db
          .select({ taskId: taskLabels.taskId, id: labels.id, name: labels.name, color: labels.color })
          .from(taskLabels)
          .innerJoin(labels, eq(labels.id, taskLabels.labelId))
          .where(inArray(taskLabels.taskId, [...taskIds]))
          .orderBy(asc(labels.name)),
        (label) => label.taskId,
      ),
    ),

    /**
     * R2 (docs/migration-0001.md §3): a user's memberships, limited to organizations the
     * caller also belongs to. For the caller that is all of them.
     */
    membershipsByUser: new DataLoader(async (userIds: readonly string[]) =>
      listEach(
        userIds,
        await db
          .select({
            organizationId: organizationMembers.organizationId,
            userId: organizationMembers.userId,
            role: organizationMembers.role,
            joinedAt: organizationMembers.createdAt,
          })
          .from(organizationMembers)
          .where(
            and(
              inArray(organizationMembers.userId, [...userIds]),
              inArray(organizationMembers.organizationId, [...callerOrgIds]),
            ),
          )
          .orderBy(asc(organizationMembers.createdAt)),
        (membership) => membership.userId,
      ),
    ),
  };
}

export type Loaders = ReturnType<typeof createLoaders>;
