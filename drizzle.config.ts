import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

// drizzle-kit doesn't read .env itself; load it when present (CI can set the variable directly).
if (existsSync('.env')) process.loadEnvFile('.env');

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');

export default defineConfig({
  dialect: 'postgresql',
  schema: './db/schema.ts',
  out: './db/migrations',
  // camelCase keys in schema.ts become snake_case columns in SQL.
  casing: 'snake_case',
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
