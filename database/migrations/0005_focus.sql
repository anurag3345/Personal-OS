-- Focus sessions: one line for each stretch of focused time.
create table public.focus_sessions (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  started_at timestamptz not null,
  -- Time spent, without pauses, and the length that was planned.
  seconds integer not null check (seconds between 1 and 86400),
  planned_seconds integer not null check (planned_seconds between 60 and 86400),
  category text not null check (category ~ '^[a-z_]{1,40}$'),
  task_id uuid,
  foreign key (task_id, user_id) references public.tasks (id, user_id)
);
create index focus_sessions_task on public.focus_sessions (task_id, user_id);

select app_private.register_synced_table('focus_sessions', array['started_at', 'seconds', 'planned_seconds', 'category',
  'task_id', 'deleted_at']);
