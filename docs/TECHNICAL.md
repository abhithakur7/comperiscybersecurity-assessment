# Technical Documentation: Data Model v1

Task 1.2. This describes the v1 schema exactly as committed: `db/schema.ts` (Drizzle), the SQL it generates in `db/migrations/0000_v1_schema.sql`, and the GraphQL API in `part1/schema.graphql`. Decisions referenced as "Assumption" are recorded in `docs/ASSUMPTIONS.md`. Every SQL statement below was run against PostgreSQL 18 with v1 applied.

## 1. Data model rationale and entity relationships

The platform is multi-tenant, and the **organization** is the tenant. The brief's "workspace" is the same thing (Assumption: workspace = organization), so workspace settings live in `organization_settings`, one row per organization.

```mermaid
erDiagram
    organizations ||--|| organization_settings : "has settings"
    organizations ||--o{ organization_members : "has"
    users ||--o{ organization_members : "joins"
    organizations ||--o{ projects : "owns"
    organizations ||--o{ labels : "owns"
    projects ||--o{ project_statuses : "defines columns"
    projects ||--o{ tasks : "contains"
    project_statuses ||--o{ tasks : "classifies"
    organization_members |o--o{ tasks : "assigned to"
    users ||--o{ tasks : "created"
    tasks ||--o{ task_labels : "tagged"
    labels ||--o{ task_labels : "applied"
    tasks ||--o{ task_comments : "has"
    users ||--o{ task_comments : "writes"
    tasks ||--o{ task_activities : "history"
    users |o--o{ task_activities : "acted"

    organizations {
        uuid id PK
        text slug UK
    }
    organization_settings {
        uuid organization_id PK,FK
        text timezone
        smallint default_task_priority
        jsonb default_statuses
    }
    users {
        uuid id PK
        text email UK "unique on lower(email)"
    }
    organization_members {
        uuid organization_id PK,FK
        uuid user_id PK,FK
        text role "owner|admin|member|viewer"
    }
    projects {
        uuid id PK
        uuid organization_id FK
        timestamptz archived_at
    }
    project_statuses {
        uuid id PK
        uuid project_id FK
        text category "fixed set of 5"
        int position
    }
    labels {
        uuid id PK
        uuid organization_id FK
    }
    tasks {
        uuid id PK
        uuid organization_id FK
        uuid project_id FK
        uuid status_id FK
        uuid assignee_id FK
        smallint priority "0-4"
        date due_date
        timestamptz deleted_at
    }
    task_labels {
        uuid task_id PK,FK
        uuid label_id PK,FK
    }
    task_comments {
        uuid id PK
        uuid task_id FK
        uuid author_id FK
    }
    task_activities {
        uuid id PK
        uuid task_id FK
        uuid actor_id FK
        text action
        text field
        jsonb old_value
        jsonb new_value
    }
```

**Users are global; everything else belongs to one organization.** A user joins organizations through `organization_members`, whose composite primary key `(organization_id, user_id)` holds the role. Roles are per organization, so the same person can be an owner in one and a viewer in another.

**Statuses are per project, but "done" is not.** Each project defines its own board columns in `project_statuses` (name, colour, `position`). Every status also maps to one of five fixed categories: `backlog`, `unstarted`, `started`, `completed`, `canceled`. Logic that needs to know whether a task is finished, such as overdue checks, reads the category and never the name. New projects copy their initial statuses from `organization_settings.default_statuses`.

**Tasks** have one assignee (Assumption), a priority stored as `smallint` 0–4 so it sorts naturally, and a `date` due date with no time component. Labels are organization-wide (Assumption) and attach through `task_labels`.

**Value sets use `text`/`smallint` plus `CHECK`, not Postgres enums.** Roles, categories, priorities and activity actions are all checked this way, which keeps changes to a value set inside a single migration (see §5).

**History is append-only.** `task_activities` records who (`actor_id`, null for system changes) did what (`action`, plus `field`, `old_value` and `new_value` as JSONB) and when. The API writes it in the same transaction as the change.

**Deletion model.** Tasks are soft-deleted (`deleted_at` and `deleted_by_id`, which `tasks_deleted_consistency_check` forces to be set and cleared together) and can be restored (Assumption 7). Comments are soft-deleted too, so a thread keeps its shape. Projects are archived, not deleted. `task_activities_task_fk` has no `ON DELETE` action, so a task cannot be hard-deleted while it still has history; the history goes away only when the whole organization is deleted. `tasks_assignee_fk` also has no action, so removing a member fails until their tasks are unassigned. The API does that in the same transaction.

IDs are `uuidv7()` (built into Postgres 18). They are time-ordered, so inserts stay at the right edge of the B-tree, and they work as a stable tiebreaker for cursor pagination.

## 2. Query patterns

**Overdue tasks assigned to me, across projects** (`viewer.assignedTasks(filter: { overdue: true })`). "Overdue" means the due date is before today in the organization's timezone and the status category is not completed or canceled (Assumption).

```sql
SELECT t.id, t.title, t.due_date, t.priority, p.name AS project, s.name AS status
FROM tasks t
JOIN organization_settings os ON os.organization_id = t.organization_id
JOIN project_statuses s ON s.id = t.status_id
JOIN projects p ON p.id = t.project_id
WHERE t.assignee_id = $1
  AND t.deleted_at IS NULL
  AND t.due_date < (now() AT TIME ZONE os.timezone)::date
  AND s.category NOT IN ('completed', 'canceled')
ORDER BY t.due_date, t.id
LIMIT 50;
```

The query needs no membership check: `tasks_assignee_fk` guarantees that the assignee is a member of the task's organization. The cutoff date differs per organization, so the plan uses `tasks_assignee_due_idx` for the assignee and reads that user's live tasks in due-date order, stopping once the `LIMIT` is filled.

**Board column counts** (the board header and the summary query):

```sql
SELECT s.id, s.name, s.category, s.position, count(t.id) AS task_count
FROM project_statuses s
LEFT JOIN tasks t
  ON t.project_id = s.project_id AND t.status_id = s.id AND t.deleted_at IS NULL
WHERE s.project_id = $1
GROUP BY s.id
ORDER BY s.position;
```

**One board column, one page** (`Project.tasks(filter: { statusIds: [...] })`), with a keyset cursor on the time-ordered id:

```sql
SELECT t.id, t.title, t.priority, t.due_date, t.assignee_id
FROM tasks t
WHERE t.project_id = $1
  AND t.status_id = $2
  AND t.deleted_at IS NULL
  AND t.id > $3
ORDER BY t.id
LIMIT 50;
```

**Task history, newest first** (`Task.activity`), paginated on `(created_at, id)`:

```sql
SELECT a.id, a.action, a.field, a.old_value, a.new_value, a.created_at, u.name AS actor
FROM task_activities a
LEFT JOIN users u ON u.id = a.actor_id
WHERE a.task_id = $1
  AND (a.created_at, a.id) < ($2, $3)
ORDER BY a.created_at DESC, a.id DESC
LIMIT 20;
```

**Changing a status and recording it in one statement.** The update and its activity row commit together. If the task is missing, soft-deleted or in another organization, nothing is written. Raw SQL must set `updated_at` itself; Drizzle's `$onUpdate` covers only ORM writes.

```sql
WITH old AS (
  SELECT id, organization_id, status_id
  FROM tasks
  WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL
  FOR UPDATE
), upd AS (
  UPDATE tasks t
  SET status_id = $3, updated_at = now()
  FROM old
  WHERE t.id = old.id
  RETURNING t.organization_id, t.id, old.status_id AS old_status, t.status_id AS new_status
)
INSERT INTO task_activities (organization_id, task_id, actor_id, action, field, old_value, new_value)
SELECT organization_id, id, $4, 'updated', 'status', to_jsonb(old_status), to_jsonb(new_status)
FROM upd
RETURNING task_id, field, old_value, new_value;
```

If `$3` is a status from a different project, `tasks_status_fk` rejects the update.

## 3. Indexing strategy and performance considerations

Every index comes from a specific access path. These are all the indexes in the v1 migration, besides the `id` primary keys:

| Index | Columns | Serves |
|---|---|---|
| `users_email_lower_key` (unique) | `lower(email)` | User by email; case-insensitive uniqueness |
| `organizations_slug_unique` (unique) | `slug` | Unique organization slug |
| `organization_members` PK | `(organization_id, user_id)` | Role check on every request |
| `organization_members_user_idx` | `user_id` | "Which organizations am I in?" |
| `projects_org_id_key` (unique) | `(organization_id, id)` | Composite-FK target; projects by organization |
| `project_statuses_project_id_key` (unique) | `(project_id, id)` | Composite-FK target for tasks; a project's columns |
| `project_statuses_project_name_lower_key` (unique) | `(project_id, lower(name))` | No duplicate column names in a project |
| `project_statuses_project_category_idx` | `(project_id, category)` | A project's statuses by category |
| `labels_org_id_key` (unique) | `(organization_id, id)` | Composite-FK target; labels by organization |
| `labels_org_name_lower_key` (unique) | `(organization_id, lower(name))` | No duplicate label names |
| `tasks_org_id_key` (unique) | `(organization_id, id)` | Composite-FK target for comments, labels, history |
| `tasks_project_status_idx` | `(project_id, status_id) WHERE deleted_at IS NULL` | Board columns and counts |
| `tasks_assignee_due_idx` | `(assignee_id, due_date) WHERE deleted_at IS NULL` | "My tasks", overdue |
| `task_labels` PK | `(task_id, label_id)` | A task's labels |
| `task_labels_label_idx` | `label_id` | Tasks with a label |
| `task_comments_task_created_idx` | `(task_id, created_at)` | A task's comment thread |
| `task_activities_task_created_idx` | `(task_id, created_at)` | A task's history, either direction |

Performance considerations:

- **Partial indexes skip soft-deleted tasks**, which keeps them smaller. The planner uses them only when the query includes `deleted_at IS NULL`, so every live-task query must state that predicate.
- **Counts are computed, not stored.** v1 has no denormalized counters, so the column-count query does one index lookup per status in `tasks_project_status_idx`. That avoids keeping a second copy in sync.
- **The column-page query sorts after the index lookup.** `tasks_project_status_idx` narrows the scan to one column's live tasks, then Postgres sorts them by `id` to apply the cursor. That is a small top-N sort at board-column sizes.
- **The overdue cutoff isn't an index bound**, because it depends on each organization's timezone. On a 100k-task test dataset the query read 76 index entries to return 50 rows for a user with 500 assigned tasks.
- **`task_activities` grows fastest**: at least one row per change, never updated. Its only secondary index is per task, which matches how history is read.

## 4. Multi-tenancy isolation approach

All tenants share one database and one schema. Every tenant-owned table has an `organization_id` column; only `users` is global. Isolation works in two layers.

**Layer 1: the database rejects cross-tenant references.** Child tables reference their parents through composite foreign keys that include `organization_id`, and they target the `(organization_id, id)` unique constraints listed above. A task's project, assignee, labels, comments and history must all be in the task's organization. Statuses are tied to the task's project by `tasks_status_fk` on `(project_id, status_id)`, and the project is tied to the organization. So a bug in the API cannot link data across tenants. For example, this insert fails with a foreign-key violation when `$2` is another organization's project:

```sql
INSERT INTO tasks (organization_id, project_id, status_id, creator_id, title)
VALUES ($1, $2, $3, $4, 'cross-tenant attempt');
```

**Layer 2: the API decides what a caller can see.** Every resolver resolves the caller's membership first:

```sql
SELECT role FROM organization_members WHERE organization_id = $1 AND user_id = $2;
```

No row means not found: the API never says that another tenant's object exists. A row gives the role, which `@requiresRole` compares against the minimum for the field (owner > admin > member > viewer). Cross-organization views, such as the overdue query above, start from the caller's memberships:

```sql
SELECT o.id, o.name, m.role
FROM organization_members m
JOIN organizations o ON o.id = m.organization_id
WHERE m.user_id = $1
ORDER BY o.name;
```

v1 does not enable Postgres row-level security, so read isolation depends on the API scoping every query; Layer 1 prevents bad writes, not bad reads. Login is a dev-only stub, but every resolver still runs these checks (Assumption). A `User` object is global, so its `email` is shown only to the user and to admins of an organization they share.

## 5. Migration strategy for evolving the schema

**Workflow.** `db/schema.ts` is the source of truth. `pnpm db:generate` writes a numbered SQL file to `db/migrations/`, which is reviewed and committed as SQL. `pnpm db:migrate` applies pending files and records each one in `drizzle.__drizzle_migrations`. `pnpm db:check` fails if two migrations branch from the same parent snapshot, which is what happens when two branches each generate one, and it warns when journal timestamps are out of order. That matters because the migrator skips any file older than the last one applied. Applied migrations are never edited: v1 is frozen at its commit, and changes ship as new files (Assumption 5).

**Transactions.** The installed `drizzle-orm` migrator runs all pending migrations in one transaction, so a failed deploy leaves the schema untouched. The flip side is that statements that can't run in a transaction, such as `CREATE INDEX CONCURRENTLY`, need a separate step outside `db:migrate`. Locks taken by `ALTER TABLE` are also held until the whole batch commits. Large-table changes should therefore ship in their own deploy.

**Expand, then contract.** Breaking changes ship in stages. First add the new column or table as nullable or unused. Then backfill in batches keyed on the time-ordered `id`, switch API reads and writes to the new shape, and only after that add `NOT NULL` or constraints. Drop the old shape in a later release. The GraphQL API follows the same rule: additions are non-breaking, and removals go through `@deprecated` first.

**Value sets.** Because value sets are `CHECK` constraints rather than enum types, changing one is a constraint swap in an ordinary migration. A hypothetical new status category would look like this:

```sql
ALTER TABLE project_statuses
  DROP CONSTRAINT project_statuses_category_check,
  ADD CONSTRAINT project_statuses_category_check
    CHECK (category IN ('backlog', 'triage', 'unstarted', 'started', 'completed', 'canceled'));
```

The matching `StatusCategory` GraphQL enum value is added in the same release.

**Runtime pin.** `uuidv7()` requires PostgreSQL 18, which `docker-compose.yml` pins (`postgres:18`).
