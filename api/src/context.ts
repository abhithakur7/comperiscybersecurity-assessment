/**
 * Per-request context: who is calling, which organizations they belong to, and the
 * request's DataLoaders. Every authorization decision in the resolvers reads `roles` or
 * `orgIds` from here, so it costs no query per object (critique N3).
 */
import { and, eq, gt, sql } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import { organizationMembers, sessions, users, type Role } from '../../db/schema.ts';
import type { Db } from './app.ts';
import { readSessionToken, sessionId } from './auth.ts';
import { createLoaders, type Loaders } from './loaders.ts';

export type Context = {
  db: Db;
  viewerId: string;
  /** The caller's role in each organization they belong to. */
  roles: ReadonlyMap<string, Role>;
  /** The same organizations as a list, for `organization_id in (...)` scopes. */
  orgIds: readonly string[];
  loaders: Loaders;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const badInput = (message: string) => new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });

/**
 * Checks an id argument before it reaches Postgres. A malformed uuid would otherwise fail
 * in the database (22P02), which the client would only see as a masked "Unexpected error".
 * Returned in lowercase, as Postgres prints uuids, so it equals the ids read back from the
 * database: loader keys and the before/after checks in updateTask compare them as strings.
 */
export function uuidArg(value: string, name: string): string {
  if (!UUID.test(value)) throw badInput(`${name} must be a UUID`);
  return value.toLowerCase();
}

/**
 * For anything a mutation can't find. It is the answer for an id that doesn't exist and for
 * one in an organization the caller doesn't belong to, so it never confirms the second exists.
 */
export const notFound = (what: string) => new GraphQLError(`${what} not found.`, { extensions: { code: 'NOT_FOUND' } });

/** Roles in order: a higher role satisfies a lower one (part1/schema.graphql). */
const RANK: Record<Role, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };
export const roleAtLeast = (role: Role, min: Role) => RANK[role] >= RANK[min];

/**
 * Enforces @requiresRole: the caller's role in the organization must be `min` or higher.
 * Mutations call it only once they've found the object in the caller's organizations, so
 * FORBIDDEN only ever reaches someone who can already see the object.
 */
export function requireRole(ctx: Context, organizationId: string, min: Role): void {
  const role = ctx.roles.get(organizationId);
  if (role === undefined || !roleAtLeast(role, min)) {
    throw new GraphQLError(`This needs the ${min} role or higher in the task's organization.`, {
      extensions: { code: 'FORBIDDEN' },
    });
  }
}

const unauthenticated = () =>
  new GraphQLError('Not logged in, or the session has expired.', {
    extensions: { code: 'UNAUTHENTICATED', http: { status: 401 } },
  });

/**
 * The caller is the user whose session the request's cookie names (login: src/auth.ts). No
 * cookie, or a session that is unknown or expired, is rejected before any resolver runs. The
 * cookie is the only way in: no header or test setting can name a user.
 */
export async function createContext(db: Db, request: Request): Promise<Context> {
  const token = readSessionToken(request);
  if (!token) throw unauthenticated();

  // One query: the live session, its user, and all their memberships.
  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      avatarUrl: users.avatarUrl,
      organizationId: organizationMembers.organizationId,
      role: organizationMembers.role,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(organizationMembers, eq(organizationMembers.userId, users.id))
    .where(and(eq(sessions.id, sessionId(token)), gt(sessions.expiresAt, sql`now()`)));
  if (rows.length === 0) throw unauthenticated();
  const viewerId = rows[0].userId;

  const roles = new Map<string, Role>();
  for (const { organizationId, role } of rows) if (organizationId && role) roles.set(organizationId, role);
  const orgIds = [...roles.keys()];

  const loaders = createLoaders(db, orgIds);
  // Query.viewer then needs no query of its own.
  loaders.user.prime(viewerId, { id: viewerId, name: rows[0].name, avatarUrl: rows[0].avatarUrl });
  return { db, viewerId, roles, orgIds, loaders };
}
