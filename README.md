# Task Board: Senior Full-Stack take-home

A multi-tenant project management platform: the Part 1 design, a Task Board API and UI built on it (Part 2), and an RFC (Part 3). Every call the brief left open is in [`docs/ASSUMPTIONS.md`](docs/ASSUMPTIONS.md), one line each with its reason.

## Deliverables

| Brief | What it is | Where |
|---|---|---|
| 1.1 Data model | GraphQL type definitions, and the Drizzle schema with the SQL it generates. Schema v1 is commit `d1bf5a0`. | [`part1/schema.graphql`](part1/schema.graphql), [`db/schema.ts`](db/schema.ts), [`db/migrations/0000_v1_schema.sql`](db/migrations/0000_v1_schema.sql) |
| 1.2 Technical docs | Rationale, query patterns, indexing, tenant isolation and migrations, for schema v1 | [`docs/TECHNICAL.md`](docs/TECHNICAL.md) |
| 1.3 AI critique | The AI's critique of v1, with the scripts and logs behind its measurements | [`docs/critique/ai-critique.md`](docs/critique/ai-critique.md), [`docs/critique/probes/`](docs/critique/probes) |
| 1.3 My analysis | Do I agree, what it missed, what to fix first | [`docs/critique/analysis.md`](docs/critique/analysis.md) |
| Fix-first migration | The fixes my analysis picked: migration 0001, and the rules it leaves to Part 2 | [`db/migrations/0001_fix_first.sql`](db/migrations/0001_fix_first.sql), [`docs/migration-0001.md`](docs/migration-0001.md) |
| 2.1 GraphQL API | Schema, resolvers and tests; the design decisions are in its README | [`api/`](api), [`api/README.md`](api/README.md) |
| 2.2 Task Board UI | The React board; the state and architecture notes are in its README | [`web/`](web), [`web/README.md`](web/README.md) |
| Beyond the brief | Approved additions: task mutations, with dragging and editing on the board, and login | `docs/ASSUMPTIONS.md` #11 and #13; the last sections of both READMEs |
| 3.1 RFC | Making the board fast for large projects: the problem, three options, the recommendation and its plan, targets and rollout | [`docs/RFC.md`](docs/RFC.md) |
| AI transcript | One file per session, exported unedited, and a commentary on my prompting | [`docs/transcripts/`](docs/transcripts), [commentary](docs/transcripts/README.md) |

## Run it

Needs Node ≥ 22.18 (it runs the TypeScript directly, with no build step), pnpm and Docker.

```sh
pnpm install
cp .env.example .env
pnpm db:up && pnpm db:migrate   # Postgres 18 in Docker, then migrations 0000–0002
pnpm db:seed                    # 2 organizations, 6 users, about 300 tasks
pnpm api:dev                    # http://localhost:4000/graphql
pnpm web:dev                    # http://localhost:5173, in a second terminal
```

Log in on the board as `ada@`, `ben@`, `chen@`, `dana@`, `eli@` or `fay@example.test`, all with the dev password **`taskboard-dev`**. Their roles differ: the [API README](api/README.md#run-it) lists them. Eli is a viewer and gets a read-only board.

**Port 5432 already in use?** Compose publishes Postgres on `POSTGRES_PORT` (default 5432), which it reads from `.env`. Everything else (drizzle-kit, the seed, the API and the tests) reads only `DATABASE_URL`. So change both in `.env`: for example `POSTGRES_PORT=5433`, and `5433` in `DATABASE_URL`.

**Checks:** `pnpm typecheck`, `pnpm test:db` and `pnpm test:api`, with the database up.

**Formatting:** `pnpm format` runs Prettier over the code, and `pnpm format:check` only reports. Markdown, CSS, the generated migrations and the frozen v1 files are left out ([`.prettierignore`](.prettierignore)).

**Browsers:** only Chrome was tested. Safari and Firefox weren't run.
