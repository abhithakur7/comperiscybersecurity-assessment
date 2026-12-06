-- Proof for critique finding P2 (board column paging), after migration 0001.
-- Reruns the critique's column-page and column-count checks (B1, B4, C1, C2 in
-- docs/critique/probes/) on the same 1.2M-task seed, with 0001 applied on top of
-- the seeded v1 database. Every write is rolled back. Output: p2-board-page.log next to this file.
--
-- To reproduce from the repo root (throwaway container, as in the critique's appendix):
--   docker run -d --rm --name critique-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=critique \
--     -p 127.0.0.1:55432:5432 --tmpfs /var/lib/postgresql:rw,size=4g postgres:18
--   until docker exec critique-pg pg_isready -U postgres -d critique; do sleep 1; done
--   docker exec -i critique-pg psql -U postgres -d critique -v ON_ERROR_STOP=1 -q < db/migrations/0000_v1_schema.sql
--   docker exec -i critique-pg psql -U postgres -d critique -v ON_ERROR_STOP=1 < docs/critique/probes/seed.sql
--   (printf '%s\n' '\timing on'; cat db/migrations/0001_fix_first.sql) | docker exec -i critique-pg psql -U postgres -d critique -v ON_ERROR_STOP=1
--   docker exec -i critique-pg psql -U postgres -d critique < db/probes/p2-board-page.sql
--   docker stop critique-pg
\set ON_ERROR_STOP 1
set client_min_messages = warning;
select id as bigp from s_p where org_n = 1 and k = 1 \gset
select id as bigdone from s_s where project_id = :'bigp' and category = 'completed' \gset

\echo '=== Indexes on tasks after 0001 ==='
select indexname, indexdef from pg_indexes where tablename = 'tasks' order by indexname;
analyze tasks;

\echo '=== Size of the Done column ==='
select count(*) as done_column_live_tasks from tasks where project_id = :'bigp' and status_id = :'bigdone' and deleted_at is null;

\echo '=== B1 rerun: first page of the Done column (TECHNICAL section 2 query as written) ==='
explain (analyze, buffers, costs off, summary on)
SELECT t.id, t.title, t.priority, t.due_date, t.assignee_id
FROM tasks t
WHERE t.project_id = :'bigp'
  AND t.status_id = :'bigdone'
  AND t.deleted_at IS NULL
  AND t.id > '00000000-0000-0000-0000-000000000000'
ORDER BY t.id
LIMIT 50;

\echo '=== B4 rerun: last page of the Done column (same query; v1 walked the primary key: 270 ms, 999,805 rows discarded) ==='
-- The critique used a fixed offset; the seed is random, so take the cursor that leaves
-- the last 16 rows, the same page size B4 returned.
select id as nearlast from (select id from tasks where project_id = :'bigp' and status_id = :'bigdone' and deleted_at is null order by id desc offset 16 limit 1) x \gset
explain (analyze, buffers, costs off, summary on)
SELECT t.id, t.title, t.priority, t.due_date, t.assignee_id
FROM tasks t
WHERE t.project_id = :'bigp'
  AND t.status_id = :'bigdone'
  AND t.deleted_at IS NULL
  AND t.id > :'nearlast'
ORDER BY t.id
LIMIT 50;

\echo '--- B5 shape for comparison: the same last page selecting only t.id (what the critique timed at 0.05 ms)'
explain (analyze, buffers, costs off, summary on)
SELECT t.id FROM tasks t
WHERE t.project_id = :'bigp' AND t.status_id = :'bigdone' AND t.deleted_at IS NULL AND t.id > :'nearlast'
ORDER BY t.id LIMIT 50;

\echo '=== C1 rerun: column counts (TECHNICAL section 2), now served by the replacement index ==='
explain (analyze, buffers, costs off, summary on)
SELECT s.id, s.name, s.category, s.position, count(t.id) AS task_count
FROM project_statuses s
LEFT JOIN tasks t
  ON t.project_id = s.project_id AND t.status_id = s.id AND t.deleted_at IS NULL
WHERE s.project_id = :'bigp'
GROUP BY s.id
ORDER BY s.position;

\echo '--- C2 rerun: same, counting an indexed column'
explain (analyze, buffers, costs off, summary on)
SELECT s.id, s.name, s.category, s.position, count(t.status_id) AS task_count
FROM project_statuses s
LEFT JOIN tasks t
  ON t.project_id = s.project_id AND t.status_id = s.id AND t.deleted_at IS NULL
WHERE s.project_id = :'bigp'
GROUP BY s.id
ORDER BY s.position;

\echo '=== Index size: the replacement against the v1 index it replaced (v1 index rebuilt in a rolled-back transaction) ==='
begin;
create index tasks_project_status_idx_v1 on tasks (project_id, status_id) where deleted_at is null;
select c.relname as index_name, pg_size_pretty(pg_relation_size(c.oid)) as size, pg_relation_size(c.oid) / 8192 as pages
from pg_class c
where c.relname in ('tasks_project_status_id_idx', 'tasks_project_status_idx_v1')
order by c.relname;
\echo '--- C2 against the v1 index, for the same-run comparison'
drop index tasks_project_status_id_idx;
explain (analyze, buffers, costs off, summary on)
SELECT s.id, s.name, s.category, s.position, count(t.status_id) AS task_count
FROM project_statuses s
LEFT JOIN tasks t
  ON t.project_id = s.project_id AND t.status_id = s.id AND t.deleted_at IS NULL
WHERE s.project_id = :'bigp'
GROUP BY s.id
ORDER BY s.position;
rollback;
