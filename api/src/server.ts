/**
 * Serves the API over HTTP. `pnpm api:dev` from the repo root. Log in first: POST /auth/login
 * with a seeded user (api/README.md), or on the board; GraphiQL at
 * http://localhost:4000/graphql then sends the session cookie.
 */
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createApp, createDb } from './app.ts';

// The repo root's .env, as drizzle.config.ts reads it (CI can set the variable directly).
const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const yoga = createApp(createDb(pool));
const server = createServer(yoga);
const port = Number(process.env.PORT ?? 4000);

server.listen(port, () => console.log(`Task Board API on http://localhost:${port}${yoga.graphqlEndpoint}`));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => void pool.end()));
}
