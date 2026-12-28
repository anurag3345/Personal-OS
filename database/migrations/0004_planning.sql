-- Tasks, Mind Space notes, goals with their check-ins, and calendar events.
-- Every link includes the owner, so nothing can point at someone else's record.

create table public.goals (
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
  priority text not null check (priority in ('low', 'medium', 'high')),
  due_on date,
  achieved_at timestamptz,
  unique (id, user_id)
);

-- One line per check-in. Progress and streaks are worked out from these, so check-ins from two
-- devices add up and never overwrite each other.
create table public.goal_checkins (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  goal_id uuid not null,
  checked_at timestamptz not null,
  progress smallint not null check (progress between 0 and 100),
  note text not null default '' check (length(note) <= 500),
  foreign key (goal_id, user_id) references public.goals (id, user_id)
);
create index goal_checkins_goal on public.goal_checkins (goal_id, user_id);

create table public.notes (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  body text not null default '' check (length(body) <= 100000),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  pinned boolean not null default false,
  archived_at timestamptz,
  unique (id, user_id)
);

create table public.tasks (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  description text not null default '' check (length(description) <= 5000),
  status text not null check (status in ('inbox', 'todo', 'doing', 'waiting', 'done', 'cancelled')),
  priority text not null check (priority in ('low', 'medium', 'high', 'urgent')),
  start_on date,
  due_on date,
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  subtasks jsonb not null default '[]' check (jsonb_typeof(subtasks) = 'array'),
  repeats jsonb check (jsonb_typeof(repeats) = 'object'),
  goal_id uuid,
  note_id uuid,
  position double precision not null default 0,
  completed_at timestamptz,
  unique (id, user_id),
  foreign key (goal_id, user_id) references public.goals (id, user_id),
  foreign key (note_id, user_id) references public.notes (id, user_id)
);
create index tasks_goal on public.tasks (goal_id, user_id);
create index tasks_note on public.tasks (note_id, user_id);

-- A whole-day event starts and ends at midnight UTC of its dates, whatever the owner's time zone.
create table public.events (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  description text not null default '' check (length(description) <= 5000),
  location text not null default '' check (length(location) <= 200),
  all_day boolean not null default false,
  starts_at timestamptz not null,
  -- Not checked against starts_at: two devices may each move one of them.
  ends_at timestamptz not null,
  repeats jsonb check (jsonb_typeof(repeats) = 'object'),
  task_id uuid,
  foreign key (task_id, user_id) references public.tasks (id, user_id)
);
create index events_task on public.events (task_id, user_id);

select app_private.register_synced_table('goals', array['title', 'description', 'category', 'priority', 'due_on',
  'achieved_at', 'deleted_at']);
select app_private.register_synced_table('goal_checkins', array['goal_id', 'checked_at', 'progress', 'note', 'deleted_at']);
select app_private.register_synced_table('notes', array['title', 'body', 'tags', 'pinned', 'archived_at', 'deleted_at']);
select app_private.register_synced_table('tasks', array['title', 'description', 'status', 'priority', 'start_on', 'due_on',
  'tags', 'subtasks', 'repeats', 'goal_id', 'note_id', 'position', 'completed_at', 'deleted_at']);
select app_private.register_synced_table('events', array['title', 'description', 'location', 'all_day', 'starts_at', 'ends_at',
  'repeats', 'task_id', 'deleted_at']);
