\set ON_ERROR_STOP 0
set client_min_messages = warning;
select id as u1 from s_u where n = 1 \gset
select id as u11 from s_u where n = 11 \gset
select id as org2 from s_o where n = 2 \gset
select id as bigp from s_p where org_n = 1 and k = 1 \gset
select id as bigdone from s_s where project_id = :'bigp' and category = 'completed' \gset

\echo '=== G2 redo. user 1 is assigned one open overdue task in org 2; org 2 gets an invalid timezone ==='
select 'plain AT TIME ZONE with an unknown zone:' as note;
select now() at time zone 'Mars/Olympus_Mons';
begin;
update tasks set assignee_id = :'u1'
where id = (select t.id from tasks t join project_statuses s on s.id = t.status_id
            where t.organization_id = :'org2' and s.category = 'started' and t.deleted_at is null
              and t.due_date < current_date - 2 limit 1);
update organization_settings set timezone = 'Mars/Olympus_Mons' where organization_id = :'org2';
SELECT count(*) AS user1_overdue_all_orgs
FROM tasks t
JOIN organization_settings os ON os.organization_id = t.organization_id
JOIN project_statuses s ON s.id = t.status_id
JOIN projects p ON p.id = t.project_id
WHERE t.assignee_id = :'u1'
  AND t.deleted_at IS NULL
  AND t.due_date < (now() AT TIME ZONE os.timezone)::date
  AND s.category NOT IN ('completed', 'canceled');
rollback;

\echo '=== B4. last page of the Done column (cursor near the end of the column) ==='
select id as nearlast from (select id from tasks where project_id = :'bigp' and status_id = :'bigdone' and deleted_at is null order by id offset 127500 limit 1) x \gset
explain (analyze, buffers, costs off, summary on)
SELECT t.id, t.title, t.priority, t.due_date, t.assignee_id
FROM tasks t
WHERE t.project_id = :'bigp'
  AND t.status_id = :'bigdone'
  AND t.deleted_at IS NULL
  AND t.id > :'nearlast'
ORDER BY t.id
LIMIT 50;
\echo '--- B5. same page with the hypothetical (project_id, status_id, id) index (rolled back)'
begin;
create index tmp_board_idx on tasks (project_id, status_id, id) where deleted_at is null;
explain (analyze, buffers, costs off, summary on)
SELECT t.id FROM tasks t
WHERE t.project_id = :'bigp' AND t.status_id = :'bigdone' AND t.deleted_at IS NULL AND t.id > :'nearlast'
ORDER BY t.id LIMIT 50;
rollback;
