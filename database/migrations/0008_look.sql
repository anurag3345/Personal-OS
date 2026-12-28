-- A choice of logos, and project categories the owner makes.
alter table public.preferences add column logo text not null default 'path' check (logo ~ '^[a-z_]{1,40}$');
update public.sync_entities set fields = fields || array['logo'] where name = 'preferences';

create table public.project_categories (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  name text not null check (length(btrim(name)) between 1 and 40),
  color text not null check (color ~ '^[a-z_]{1,40}$')
);
select app_private.register_synced_table('project_categories', array['name', 'color', 'deleted_at']);

-- A project names one of the built-in categories, or one of the owner's by its id. A project whose
-- category was deleted shows under Other, so this is not a foreign key.
alter table public.projects drop constraint projects_category_check;
alter table public.projects add constraint projects_category_check check (category ~ '^[a-z0-9_-]{1,40}$');
