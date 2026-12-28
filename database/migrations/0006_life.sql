-- Projects with their milestones, habits with one row per finished day, and the journal.
-- Tasks, notes, goals, events and transactions can belong to a project.

create table public.projects (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  name text not null check (length(btrim(name)) between 1 and 200),
  description text not null default '' check (length(description) <= 5000),
  category text not null check (category ~ '^[a-z_]{1,40}$'),
  status text not null check (status in ('planning', 'active', 'on_hold', 'completed', 'archived')),
  priority text not null check (priority in ('low', 'medium', 'high')),
  icon text not null default 'folder' check (icon ~ '^[a-z_]{1,40}$'),
  start_on date,
  due_on date,
  -- Set by hand. Null means it is worked out from the tasks and milestones.
  progress smallint check (progress between 0 and 100),
  completed_at timestamptz,
  unique (id, user_id)
);

create table public.project_milestones (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  project_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  due_on date,
  completed_at timestamptz,
  foreign key (project_id, user_id) references public.projects (id, user_id)
);
create index project_milestones_project on public.project_milestones (project_id, user_id);

alter table public.tasks
  add column project_id uuid,
  -- The day it was picked for in My Day, apart from when it is due.
  add column planned_on date,
  add foreign key (project_id, user_id) references public.projects (id, user_id);
alter table public.notes add column project_id uuid, add foreign key (project_id, user_id) references public.projects (id, user_id);
alter table public.goals add column project_id uuid, add foreign key (project_id, user_id) references public.projects (id, user_id);
alter table public.transactions add column project_id uuid, add foreign key (project_id, user_id) references public.projects (id, user_id);
alter table public.events
  add column project_id uuid,
  -- Shown on the life timeline.
  add column important boolean not null default false,
  add foreign key (project_id, user_id) references public.projects (id, user_id);
create index tasks_project on public.tasks (project_id, user_id);
create index notes_project on public.notes (project_id, user_id);
create index goals_project on public.goals (project_id, user_id);
create index transactions_project on public.transactions (project_id, user_id);
create index events_project on public.events (project_id, user_id);

create table public.habits (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  description text not null default '' check (length(description) <= 5000),
  category text not null check (category ~ '^[a-z_]{1,40}$'),
  -- The chosen days, 0 for Sunday. Empty means any day, "per_week" times.
  weekdays smallint[] not null default '{}' check (weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]),
  per_week smallint not null default 7 check (per_week between 1 and 7),
  start_on date not null,
  goal_id uuid,
  archived_at timestamptz,
  unique (id, user_id),
  foreign key (goal_id, user_id) references public.goals (id, user_id)
);
create index habits_goal on public.habits (goal_id, user_id);

-- The id is made from the habit and the day, so ticking the same day on two devices gives one row.
-- Taking a tick back sets deleted_at.
create table public.habit_logs (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  habit_id uuid not null,
  day date not null,
  foreign key (habit_id, user_id) references public.habits (id, user_id)
);
create index habit_logs_habit on public.habit_logs (habit_id, user_id);

create table public.journal_entries (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  day date not null,
  title text not null default '' check (length(title) <= 200),
  body text not null default '' check (length(body) <= 100000),
  mood smallint check (mood between 1 and 5),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  -- A moment to remember, shown on the life timeline.
  important boolean not null default false
);

select app_private.register_synced_table('projects', array['name', 'description', 'category', 'status', 'priority', 'icon',
  'start_on', 'due_on', 'progress', 'completed_at', 'deleted_at']);
select app_private.register_synced_table('project_milestones', array['project_id', 'title', 'due_on', 'completed_at', 'deleted_at']);
select app_private.register_synced_table('habits', array['title', 'description', 'category', 'weekdays', 'per_week', 'start_on',
  'goal_id', 'archived_at', 'deleted_at']);
select app_private.register_synced_table('habit_logs', array['habit_id', 'day', 'deleted_at']);
select app_private.register_synced_table('journal_entries', array['day', 'title', 'body', 'mood', 'tags', 'important', 'deleted_at']);

-- The tables that changed, with their new fields. Money still asks before settling a conflict.
update public.sync_entities set fields = fields || array['project_id', 'planned_on'] where name = 'tasks';
update public.sync_entities set fields = fields || array['project_id'] where name in ('notes', 'goals', 'transactions');
update public.sync_entities set fields = fields || array['project_id', 'important'] where name = 'events';
