/**
 * Per-request context: who is calling, which organizations they belong to, and the
 * request's DataLoaders. Every authorization decision in the resolvers reads `roles` or
 * `orgIds` from here, so it costs no query per object (critique N3).
 */
import { eq } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import { organizationMembers, users, type Role } from '../../db/schema.ts';
import type { Db } from './app.ts';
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
 */
export function uuidArg(value: string, name: string): string {
  if (!UUID.test(value)) throw badInput(`${name} must be a UUID`);
  return value;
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
  new GraphQLError('Missing or unknown x-user-id header.', {
    extensions: { code: 'UNAUTHENTICATED', http: { status: 401 } },
  });

/**
 * The dev-only login stub (docs/ASSUMPTIONS.md): the caller is whichever user id the
 * x-user-id header names. It must be an existing user; anything else is rejected before
 * any resolver runs. Real authentication would replace only this function.
 */
export async function createContext(db: Db, request: Request): Promise<Context> {
  const viewerId = request.headers.get('x-user-id')?.trim();
  if (!viewerId || !UUID.test(viewerId)) throw unauthenticated();

  // One query: the user (to check they exist) and all their memberships.
  const rows = await db
    .select({
      name: users.name,
      avatarUrl: users.avatarUrl,
      organizationId: organizationMembers.organizationId,
      role: organizationMembers.role,
    })
    .from(users)
    .leftJoin(organizationMembers, eq(organizationMembers.userId, users.id))
    .where(eq(users.id, viewerId));
  if (rows.length === 0) throw unauthenticated();

  const roles = new Map<string, Role>();
  for (const { organizationId, role } of rows) if (organizationId && role) roles.set(organizationId, role);
  const orgIds = [...roles.keys()];

  const loaders = createLoaders(db, orgIds);
  // Query.viewer then needs no query of its own.
  loaders.user.prime(viewerId, { id: viewerId, name: rows[0].name, avatarUrl: rows[0].avatarUrl });
  return { db, viewerId, roles, orgIds, loaders };
}
