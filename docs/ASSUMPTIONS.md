# Assumptions & Decisions

The brief asks for reasonable assumptions wherever it is ambiguous, documented in the submission. These are the calls made, one line each with the reason.

## Decisions

1. **Transcript:** all AI work happens in Claude Code in this repo, and the transcript is exported at the end of each session. *Why:* the brief requires a complete, unedited transcript, which is only possible if no AI work happens outside the logged sessions.
2. **Prose:** Claude writes the 1.3 analysis, the Part 2 explanations and the RFC from my bullet points. *Why:* the brief treats AI as a force multiplier; the judgment comes from my bullets, and the transcript shows them.
3. **Runtime:** pnpm, Postgres via docker compose, connection string from `.env`; the board runs against the live API with seeded sample data. *Why:* the brief asks for code reviewers can run, and a real Postgres runs the actual Part 1 SQL rather than mocks.
4. **Continuity:** Part 2 is a working slice of the Part 1 schema; the RFC's framing will be decided when Part 3 is written. *Why:* the API exercises the design it came from instead of a second data model.
5. **Schema versioning:** 1.1 and 1.2 stay as v1, exactly what the 1.3 critique reviewed; only the fixes I pick in my 1.3 analysis go in, as a follow-up migration, and Part 2 builds on it. v1 is commit `d1bf5a0`; after it, `db/schema.ts` keeps changing because `db:generate` builds each migration from it, but `0000_v1_schema.sql` and `TECHNICAL.md` are never edited. *Why:* the critique must point at a version that still exists, and the follow-up migration puts the 1.2 migration strategy into practice.
6. **Data model in Drizzle:** `db/schema.ts` is the ORM definition, and the SQL migration drizzle-kit generates from it is the SQL deliverable; the git commit is the v1 freeze. *Why:* Drizzle stays close to SQL, so the generated migration still reads as the SQL deliverable.
7. **Tasks are soft-deleted and can be restored.** *Why:* mistakes can be undone and activity history stays intact.
8. **API server:** the Part 2 API is a pnpm workspace package in `api/`, on GraphQL Yoga. *Why:* Apollo Server 5 requires graphql `^16.11` and the repo uses 17.1.0; Yoga 6 accepts 17, and a test run on 17.1.0 confirmed it.
9. **R1, the S2 role rule, is documented only (`docs/migration-0001.md` §3); the Part 2 API builds R2, the S1 check.** *Why:* Part 2 only needs task queries, and the 0001 trigger already stops an organization from losing its last owner.
10. **Frontend:** the Part 2 board is a pnpm workspace package in `web/` (Vite + React 19), on Apollo Client 4. *Why:* Apollo Client 4.3.9 declares graphql `^16 || ^17`, and a run on 17.1.0 against the real API confirmed it; graphql-request allows only graphql 14–16.

## Smaller assumptions

- **Workspace = organization.** *Why:* the brief gives roles per organization and settings per workspace without defining a separate workspace level, so one tenant level keeps the model simple.
- **Login is a dev-only stub: the API takes the caller's user id from an `x-user-id` header. Every resolver still enforces authorization.** *Why:* the brief requires authorization (users see only their organizations' tasks), not authentication.
- **A "page" is ≈ 500 words of prose, code blocks excluded (so 2–3 pages ≈ 1,000–1,500 words).** *Why:* markdown has no pages.
- **The 1.3 limit of 500–750 words applies to my written analysis only; the AI critique output has no limit.** *Why:* Task 1.3 attaches the limit to "Your written analysis"; the summary on page 5 groups both items under one limit but doesn't override the task text.
- **The 1.3 "100x" baseline is 500 orgs and a largest project of 2,000 tasks (the brief's figures), plus assumed averages: 20 members and 10 projects per org, 300 tasks per project (1.5M tasks), and 10 activity rows and 2 comments per task. At 100x that is about 150M tasks and 1.5B activity rows; the full table is in `docs/critique/ai-critique.md` §2.** *Why:* the brief gives no current volume for Part 1, so the critique reuses the brief's only figures and labels everything else as assumed. It treats growth in breadth (more tenants) and in depth (bigger tenants, accumulating history) separately, because they slow different queries.
- **RFC metrics beyond the brief's own figures are labeled as assumed.** *Why:* the brief gives only 500+ orgs, 2,000+ tasks and 6–8 s load times; any other number is an estimate, not a measurement.
- **Part 2 task lists are in `id` order (creation order), with no other sort.** *Why:* the brief asks for filtering and cursor pagination, not sorting, and `id` order is what the 0001 board index serves.
- **The board is a Kanban board by status, and each column pages its own tasks.** *Why:* the columns are the project's custom statuses, and Part 3 is about this kind of board.
- **The board's dev user switcher only sets the `x-user-id` stub header, and lists the seeded users.** *Why:* reviewers can see authorization at work without a login.
- **One assignee per task.** *Why:* the brief's "tasks with assignees" reads as the plural of tasks; one assignee keeps filtering and "tasks per assignee" simple.
- **Labels are organization-wide, shared by all projects.** *Why:* the brief doesn't scope labels; org-wide labels allow filtering by label across projects.
- **"Overdue" = due date before today in the org's timezone, and the status category is not completed or canceled (decided by joining the status, not a stored copy).** *Why:* with custom statuses the name can't say whether a task is done; at this scale the join is cheap and there is no second copy to keep in sync.
- **Workspace settings are a small, representative typed set (timezone, default priority, project-creation permission, default statuses).** *Why:* the brief doesn't say which settings exist.
- **Target ≈ 5 hours of active work.** *Why:* the brief recommends 4–5 hours, and the transcript's timestamps show elapsed time.
