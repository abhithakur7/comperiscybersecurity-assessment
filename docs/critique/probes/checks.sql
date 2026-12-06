-- Task 1.3 critique checks against v1. Every write is rolled back.
\set ON_ERROR_STOP 0
set client_min_messages = warning;

select id as u1 from s_u where n = 1 \gset
select id as u51 from s_u where n = 51 \gset
select id as u4999 from s_u where n = 4999 \gset
select id as org1 from s_o where n = 1 \gset
select id as org2 from s_o where n = 2 \gset
select id as org500 from s_o where n = 500 \gset
select id as bigp from s_p where org_n = 1 and k = 1 \gset
select id as smallp from s_p where org_n = 7 and k = 3 \gset
select id as bigdone from s_s where project_id = :'bigp' and category = 'completed' \gset
select id as bigprog from s_s where project_id = :'bigp' and category = 'started' \gset

\echo '=== A. Overdue query (TECHNICAL.md section 2, verbatim) ==='
\echo '--- A1. user 1: ~20k assigned tasks in org 1, most completed with past due dates'
select count(*) filter (where s.category in ('completed','canceled')) as closed_assigned,
       count(*) filter (where s.category not in ('completed','canceled')) as open_assigned
from tasks t join project_statuses s on s.id = t.status_id
where t.assignee_id = :'u1' and t.deleted_at is null;
explain (analyze, buffers, costs off, summary on)
SELECT t.id, t.title, t.due_date, t.priority, p.name AS project, s.name AS status
FROM tasks t
JOIN organization_settings os ON os.organization_id = t.organization_id
JOIN project_statuses s ON s.id = t.status_id
JOIN projects p ON p.id = t.project_id
WHERE t.assignee_id = :'u1'
  AND t.deleted_at IS NULL
  AND t.due_date < (now() AT TIME ZONE os.timezone)::date
  AND s.category NOT IN ('completed', 'canceled')
ORDER BY t.due_date, t.id
LIMIT 50;
\echo '--- A2. user 51: ~200 assigned tasks (typical user)'
explain (analyze, costs off, summary on)
SELECT t.id
FROM tasks t
JOIN organization_settings os ON os.organization_id = t.organization_id
JOIN project_statuses s ON s.id = t.status_id
JOIN projects p ON p.id = t.project_id
WHERE t.assignee_id = :'u51'
  AND t.deleted_at IS NULL
  AND t.due_date < (now() AT TIME ZONE os.timezone)::date
  AND s.category NOT IN ('completed', 'canceled')
ORDER BY t.due_date, t.id
LIMIT 50;

\echo '=== B. One board column, one page (TECHNICAL.md section 2), Done column of the 200k-task project ==='
select count(*) as done_column_live_tasks from tasks where project_id = :'bigp' and status_id = :'bigdone' and deleted_at is null;
explain (analyze, buffers, costs off, summary on)
SELECT t.id, t.title, t.priority, t.due_date, t.assignee_id
FROM tasks t
WHERE t.project_id = :'bigp'
  AND t.status_id = :'bigdone'
  AND t.deleted_at IS NULL
  AND t.id > '00000000-0000-0000-0000-000000000000'
ORDER BY t.id
LIMIT 50;
\echo '--- B2. same query with a hypothetical (project_id, status_id, id) partial index (rolled back)'
begin;
create index tmp_board_idx on tasks (project_id, status_id, id) where deleted_at is null;
explain (analyze, buffers, costs off, summary on)
SELECT t.id, t.title, t.priority, t.due_date, t.assignee_id
FROM tasks t
WHERE t.project_id = :'bigp' AND t.status_id = :'bigdone' AND t.deleted_at IS NULL
  AND t.id > '00000000-0000-0000-0000-000000000000'
ORDER BY t.id LIMIT 50;
rollback;
\echo '--- B3. order by DUE_DATE (a TaskOrderField) on the same column: no supporting index'
explain (analyze, costs off, summary on)
SELECT t.id FROM tasks t
WHERE t.project_id = :'bigp' AND t.status_id = :'bigprog' AND t.deleted_at IS NULL
ORDER BY t.due_date, t.id LIMIT 50;

\echo '=== C. Column counts (TECHNICAL.md section 2) on the 200k-task project ==='
explain (analyze, buffers, costs off, summary on)
SELECT s.id, s.name, s.category, s.position, count(t.id) AS task_count
FROM project_statuses s
LEFT JOIN tasks t
  ON t.project_id = s.project_id AND t.status_id = s.id AND t.deleted_at IS NULL
WHERE s.project_id = :'bigp'
GROUP BY s.id
ORDER BY s.position;
\echo '--- C2. same, counting an indexed column instead of t.id'
explain (analyze, buffers, costs off, summary on)
SELECT s.id, s.name, s.category, s.position, count(t.status_id) AS task_count
FROM project_statuses s
LEFT JOIN tasks t
  ON t.project_id = s.project_id AND t.status_id = s.id AND t.deleted_at IS NULL
WHERE s.project_id = :'bigp'
GROUP BY s.id
ORDER BY s.position;

\echo '=== D. Deleting an unused status: tasks_status_fk check vs the partial index ==='
begin;
insert into project_statuses (organization_id, project_id, name, category, position)
select organization_id, id, 'Unused', 'started', 9 from projects where id = :'smallp' returning id as unused \gset
explain (analyze, costs off, summary on) delete from project_statuses where id = :'unused';
rollback;
\echo '--- D2. the RI lookup Postgres runs for that FK (no deleted_at predicate)'
explain (costs off) select 1 from tasks where project_id = :'smallp' and status_id = :'bigdone';
\echo '--- D3. deleteStatus move step, which includes soft-deleted tasks'
explain (costs off) update tasks set status_id = :'bigprog' where project_id = :'bigp' and status_id = :'bigdone';
\echo '--- D4. same delete with a full (non-partial) (project_id, status_id) index (rolled back)'
begin;
create index tmp_status_fk_idx on tasks (project_id, status_id);
insert into project_statuses (organization_id, project_id, name, category, position)
select organization_id, id, 'Unused', 'started', 9 from projects where id = :'smallp' returning id as unused \gset
explain (analyze, costs off, summary on) delete from project_statuses where id = :'unused';
rollback;

\echo '=== E. Deleting a small organization (org 500, 2,000 tasks) ==='
begin;
update tasks set assignee_id = null where organization_id = :'org500' and assignee_id is not null;
explain (analyze, costs off, summary on) delete from organizations where id = :'org500';
rollback;
\echo '--- E2. the lookup behind task_activities.organization_id ON DELETE CASCADE'
explain (costs off) delete from task_activities where organization_id = :'org500';

\echo '=== F. Removing user 1 from org 1 (the 200k-task org) ==='
begin;
explain (analyze, costs off, summary on) update tasks set assignee_id = null where organization_id = :'org1' and assignee_id = :'u1';
explain (analyze, costs off, summary on) delete from organization_members where organization_id = :'org1' and user_id = :'u1';
rollback;

\echo '=== G. organization_settings guarantees ==='
\echo '--- G1. org with no settings row: its overdue task disappears from the cross-org overdue list'
begin;
insert into organizations (name, slug) values ('No settings', 'no-settings') returning id as nso \gset
insert into organization_members values (:'nso', :'u51', 'owner');
insert into projects (organization_id, name, created_by_id) values (:'nso', 'P', :'u51') returning id as nsp \gset
insert into project_statuses (organization_id, project_id, name, category, position) values (:'nso', :'nsp', 'Doing', 'started', 0) returning id as nss \gset
insert into tasks (organization_id, project_id, status_id, assignee_id, creator_id, title, due_date)
values (:'nso', :'nsp', :'nss', :'u51', :'u51', 'Overdue in settings-less org', current_date - 5);
select count(*) as overdue_rows_for_u51_including_new_org
FROM tasks t
JOIN organization_settings os ON os.organization_id = t.organization_id
JOIN project_statuses s ON s.id = t.status_id
WHERE t.assignee_id = :'u51' AND t.deleted_at IS NULL
  AND t.due_date < (now() AT TIME ZONE os.timezone)::date
  AND s.category NOT IN ('completed', 'canceled')
  AND t.organization_id = :'nso';
rollback;
\echo '--- G2. invalid timezone accepted, then the overdue query fails for every member of that org'
begin;
update organization_settings set timezone = 'Mars/Olympus_Mons' where organization_id = :'org2';
select 'timezone accepted' as result;
SELECT count(*)
FROM tasks t
JOIN organization_settings os ON os.organization_id = t.organization_id
JOIN project_statuses s ON s.id = t.status_id
WHERE t.assignee_id = :'u1' AND t.deleted_at IS NULL
  AND t.due_date < (now() AT TIME ZONE os.timezone)::date
  AND s.category NOT IN ('completed', 'canceled');
rollback;
\echo '--- G3. default_statuses: default value, and malformed values accepted'
select column_default from information_schema.columns where table_name = 'organization_settings' and column_name = 'default_statuses';
begin;
update organization_settings set default_statuses = '{"not": "an array"}' where organization_id = :'org2';
update organization_settings set default_statuses = '[{"name": "X", "category": "bogus", "color": 7}]' where organization_id = :'org2';
select 'malformed default_statuses accepted' as result;
rollback;

\echo '=== H. Duplicate status positions in one project ==='
begin;
insert into project_statuses (organization_id, project_id, name, category, position)
select organization_id, id, 'Dup position', 'started', 0 from projects where id = :'smallp';
select position, count(*) from project_statuses where project_id = :'smallp' group by position having count(*) > 1;
rollback;

\echo '=== I. "Append-only" task_activities accepts UPDATE and DELETE ==='
begin;
with u as (update task_activities set actor_id = null, new_value = '"rewritten"' where task_id in (select id from tasks where project_id = :'smallp' limit 1) returning 1)
select count(*) as activity_rows_rewritten from u;
with d as (delete from task_activities where task_id in (select id from tasks where project_id = :'smallp' limit 1) returning 1)
select count(*) as activity_rows_deleted from d;
rollback;

\echo '=== J. Non-members as comment author / task creator / activity actor ==='
begin;
insert into task_comments (organization_id, task_id, author_id, body)
select organization_id, id, :'u4999', 'comment by a user who is not in this org' from tasks where project_id = :'smallp' limit 1;
insert into tasks (organization_id, project_id, status_id, creator_id, title)
select p.organization_id, p.id, s.id, :'u4999', 'created by non-member' from projects p join project_statuses s on s.project_id = p.id where p.id = :'smallp' limit 1;
select 'non-member author and creator accepted' as result;
rollback;

\echo '=== K. Task created in an archived project ==='
begin;
update projects set archived_at = now() where id = :'smallp';
insert into tasks (organization_id, project_id, status_id, creator_id, title)
select p.organization_id, p.id, s.id, p.created_by_id, 'new task in archived project' from projects p join project_statuses s on s.project_id = p.id where p.id = :'smallp' limit 1;
select 'insert into archived project accepted' as result;
rollback;

\echo '=== L. Changing a status category reclassifies tasks with no history ==='
begin;
select count(*) as overdue_before from tasks t join project_statuses s on s.id = t.status_id
where t.project_id = :'bigp' and t.deleted_at is null and t.due_date < current_date and s.category not in ('completed','canceled');
select count(*) as activity_rows_before from task_activities where organization_id = :'org1';
update project_statuses set category = 'started' where id = :'bigdone';
select count(*) as overdue_after from tasks t join project_statuses s on s.id = t.status_id
where t.project_id = :'bigp' and t.deleted_at is null and t.due_date < current_date and s.category not in ('completed','canceled');
select count(*) as activity_rows_after from task_activities where organization_id = :'org1';
rollback;

\echo '=== M. Zero owners is a valid state for the database ==='
begin;
update organization_members set role = 'admin' where organization_id = :'org2' and role = 'owner';
select count(*) filter (where role = 'owner') as owners_left from organization_members where organization_id = :'org2';
rollback;

\echo '=== N. Raw SQL update leaves updated_at unchanged ==='
begin;
select updated_at as before from tasks where project_id = :'smallp' order by id limit 1 \gset
update tasks set title = 'renamed by raw SQL' where id = (select id from tasks where project_id = :'smallp' order by id limit 1);
select (updated_at = :'before'::timestamptz) as updated_at_unchanged from tasks where project_id = :'smallp' order by id limit 1;
rollback;

\echo '=== O. Sizes: tasks and its indexes, task_activities and its indexes ==='
select c.relname, pg_size_pretty(pg_relation_size(c.oid)) as size
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in
  ('tasks', 'tasks_pkey', 'tasks_org_id_key', 'tasks_project_status_idx', 'tasks_assignee_due_idx',
   'task_activities', 'task_activities_pkey', 'task_activities_task_created_idx')
order by c.relname;

\echo '=== P. RLS and policies in v1 ==='
select relname, relrowsecurity from pg_class where relname in ('tasks', 'projects', 'task_activities');
select count(*) as policies from pg_policies;
