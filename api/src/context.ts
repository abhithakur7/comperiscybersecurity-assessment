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
