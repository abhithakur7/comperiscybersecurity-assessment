/**
 * Builds the GraphQL Yoga app. server.ts serves it over HTTP; the tests call it directly
 * with yoga.fetch(), so they need no open port.
 */
import { readFileSync } from 'node:fs';
import type { Logger } from 'drizzle-orm';
import { drizzle, type NodePgDatabase, type NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { useCSRFPrevention } from '@graphql-yoga/plugin-csrf-prevention';
import { createSchema, createYoga } from 'graphql-yoga';
import type pg from 'pg';
import { useAuthRoutes } from './auth.ts';
import { createContext, type Context } from './context.ts';
import { resolvers } from './resolvers.ts';

export type Db = NodePgDatabase;
/** The database or a transaction on it: both run the same queries. */
export type Queryable = PgDatabase<NodePgQueryResultHKT>;

/** `logger` lets the tests count queries. */
export function createDb(pool: pg.Pool, logger?: Logger): Db {
  // Same casing as drizzle.config.ts: camelCase keys in db/schema.ts are snake_case columns.
  return drizzle(pool, { casing: 'snake_case', logger });
}

const typeDefs = readFileSync(new URL('../schema.graphql', import.meta.url), 'utf8');

export function createApp(db: Db) {
  return createYoga({
    schema: createSchema<Context>({ typeDefs, resolvers }),
    context: ({ request }) => createContext(db, request),
    // A session cookie logs the caller in, so other origins must get nothing (docs/ASSUMPTIONS.md
    // #13). The board calls the API through the Vite proxy on its own origin and needs no CORS.
    // Yoga's default would echo any Origin back with Access-Control-Allow-Credentials: true.
    cors: false,
    plugins: [
      // Refuses form, multipart, text/plain and content-type-less requests, which a page on
      // another origin can send without a preflight, unless they carry x-graphql-yoga-csrf.
      // JSON passes: a browser must preflight it, and cors: false refuses the preflight.
      useCSRFPrevention(),
      // POST /auth/login and /auth/logout.
      useAuthRoutes(db),
    ],
    // Errors the resolvers didn't raise on purpose (SQL errors and the like) reach the
    // client as "Unexpected error.", never with their message.
    maskedErrors: true,
    logging: process.env.NODE_ENV === 'test' ? false : 'info',
  });
}
