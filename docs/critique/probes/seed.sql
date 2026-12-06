-- Seed for the Task 1.3 critique checks. Throwaway database only.
-- Shape: 500 orgs x 10 members x 10 projects x 5 statuses; 200 tasks per project,
-- except org 1 / project 1 which has 200,000 (the "large project" stress case).
-- Completed/canceled tasks have past due dates, as real finished work does.
set client_min_messages = warning;
\timing on

insert into users (email, name)
select 'u' || g || '@example.test', 'User ' || g from generate_series(1, 5000) g;
create table s_u as select id, row_number() over (order by id) as n from users;
create unique index on s_u (n);

insert into organizations (name, slug)
select 'Org ' || g, 'org-' || g from generate_series(1, 500) g;
create table s_o as select id, row_number() over (order by id) as n from organizations;

insert into organization_settings (organization_id, timezone)
select id, (array['UTC', 'America/New_York', 'Asia/Kolkata', 'Europe/Berlin'])[1 + (n % 4)] from s_o;

insert into organization_members (organization_id, user_id, role)
select o.id, u.id,
       case when k = 0 then 'owner' when k = 1 then 'admin' when k < 9 then 'member' else 'viewer' end
from s_o o
cross join generate_series(0, 9) k
join s_u u on u.n = (o.n - 1) * 10 + k + 1;

-- User 1 (owner of org 1) is also a member of orgs 2..5.
insert into organization_members (organization_id, user_id, role)
select o.id, (select id from s_u where n = 1), 'member' from s_o o where o.n between 2 and 5;

insert into projects (organization_id, name, created_by_id)
select o.id, 'Project ' || o.n || '-' || k, u.id
from s_o o cross join generate_series(1, 10) k join s_u u on u.n = (o.n - 1) * 10 + 1;
create table s_p as
select p.id, p.organization_id, o.n as org_n,
       row_number() over (partition by p.organization_id order by p.id) as k
from projects p join s_o o on o.id = p.organization_id;

insert into project_statuses (organization_id, project_id, name, category, position)
select p.organization_id, p.id, v.name, v.cat, v.pos
from s_p p
cross join (values ('Backlog', 'backlog', 0), ('Todo', 'unstarted', 1), ('In Progress', 'started', 2),
                   ('Done', 'completed', 3), ('Canceled', 'canceled', 4)) v(name, cat, pos);
create table s_s as select id, project_id, category from project_statuses;
create index on s_s (project_id, category);

insert into tasks (organization_id, project_id, status_id, assignee_id, creator_id, title,
                   priority, due_date, deleted_at, deleted_by_id)
select p.organization_id, p.id, s.id,
       case when r.unassigned then null else u.id end,
       u.id, 'Task ' || g, r.prio,
       case when r.cat in ('completed', 'canceled') then current_date - (1 + (r.dr * 700)::int)
            when r.dr < 0.2 then null
            when r.dr < 0.5 then current_date - (1 + (r.dr * 60)::int)
            else current_date + (r.dr * 90)::int end,
       case when r.del then now() end,
       case when r.del then u.id end
from s_p p
cross join lateral generate_series(1, case when p.org_n = 1 and p.k = 1 then 200000 else 200 end) g
cross join lateral (
  select case when x < 0.65 then 'completed' when x < 0.72 then 'canceled' when x < 0.80 then 'backlog'
              when x < 0.90 then 'unstarted' else 'started' end as cat,
         dr, unassigned, del, mk, prio
  from (select random() + g * 0 as x, random() as dr, random() < 0.05 as unassigned,
               random() < 0.02 as del, floor(random() * 10)::int as mk, floor(random() * 5)::int as prio) r0
) r
join s_s s on s.project_id = p.id and s.category = r.cat
join s_u u on u.n = (p.org_n - 1) * 10 + r.mk + 1;

insert into task_activities (organization_id, task_id, actor_id, action)
select organization_id, id, creator_id, 'created' from tasks;
insert into task_activities (organization_id, task_id, actor_id, action, field, old_value, new_value)
select organization_id, id, creator_id, 'updated', 'status', to_jsonb(status_id), to_jsonb(status_id) from tasks;

vacuum analyze;

select 'users' t, count(*) from users union all
select 'organizations', count(*) from organizations union all
select 'projects', count(*) from projects union all
select 'tasks', count(*) from tasks union all
select 'task_activities', count(*) from task_activities;
