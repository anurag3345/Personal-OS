-- Foundation: ownership, sync bookkeeping and the first synced entities.
--
-- Conventions every later migration must follow:
--   * Ids are UUIDs made on the device, so a resent change can never duplicate a record.
--   * Every table in "public" has row level security and grants nothing to "anonymous".
--   * Clients can never DELETE. They set deleted_at, which other devices can then see.
--   * Money columns use numeric, never float.
-- To add a synced table: create it with the system columns below, then call
--   select app_private.register_synced_table('table_name', array['field', ...]);

create schema if not exists app_private;
revoke all on schema app_private from public;

-- Neon can be set to grant access to new public tables automatically. Turn that off so
-- each table states its own access.
alter default privileges in schema public revoke all on tables from authenticated, anonymous;
alter default privileges in schema public revoke all on functions from public, authenticated, anonymous;

---------------------------------------------------------------------------------------------
-- Sync bookkeeping
---------------------------------------------------------------------------------------------

-- Identifies this copy of the database. Restoring a backup replaces it, which tells every
-- device to compare all of its data with the server instead of only asking for news.
create table public.sync_epoch (
  singleton boolean primary key default true check (singleton),
  epoch uuid not null default gen_random_uuid()
);
insert into public.sync_epoch default values;

-- One counter per owner. Bumping it locks the row until commit, so revisions become visible
-- in order and a device can never skip one that was still being written.
create table public.sync_state (
  user_id uuid primary key default (auth.user_id())::uuid,
  last_rev bigint not null default 0
);

-- Which tables sync, and which of their columns a device may write.
create table public.sync_entities (
  name text primary key,
  fields text[] not null
);

-- Every change already handled. This is what makes resending safe.
create table public.sync_mutations (
  user_id uuid not null default (auth.user_id())::uuid,
  mutation_id uuid not null,
  received_at timestamptz not null default now(),
  primary key (user_id, mutation_id)
);

-- Values that lost when the same field was edited in two places.
create table public.record_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default (auth.user_id())::uuid,
  entity text not null references public.sync_entities (name),
  record_id uuid not null,
  mutation_id uuid not null,
  lost_values jsonb not null,
  kept_values jsonb not null,
  created_at timestamptz not null default now()
);
create index record_history_recent on public.record_history (user_id, created_at desc);

alter table public.sync_epoch enable row level security;
alter table public.sync_state enable row level security;
alter table public.sync_entities enable row level security;
alter table public.sync_mutations enable row level security;
alter table public.record_history enable row level security;

create policy "signed-in read" on public.sync_epoch for select to authenticated using (true);
create policy "signed-in read" on public.sync_entities for select to authenticated using (true);
create policy "owner" on public.sync_state for all to authenticated
  using ((select auth.user_id())::uuid = user_id) with check ((select auth.user_id())::uuid = user_id);
create policy "owner" on public.sync_mutations for all to authenticated
  using ((select auth.user_id())::uuid = user_id) with check ((select auth.user_id())::uuid = user_id);
create policy "owner" on public.record_history for all to authenticated
  using ((select auth.user_id())::uuid = user_id) with check ((select auth.user_id())::uuid = user_id);

revoke all on public.sync_epoch, public.sync_state, public.sync_entities, public.sync_mutations,
  public.record_history from public, anonymous, authenticated;
grant usage on schema public to authenticated;
grant select on public.sync_epoch, public.sync_entities to authenticated;
grant select, insert, update on public.sync_state to authenticated;
grant select, insert on public.sync_mutations, public.record_history to authenticated;

create function public.assign_rev() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.sync_state as s (user_id, last_rev) values (new.user_id, 1)
  on conflict (user_id) do update set last_rev = s.last_rev + 1
  returning s.last_rev into new.rev;
  return new;
end $$;

create function app_private.register_synced_table(p_table text, p_fields text[]) returns void
language plpgsql set search_path = '' as $$
begin
  insert into public.sync_entities (name, fields) values (p_table, p_fields)
  on conflict (name) do update set fields = excluded.fields;

  execute format('alter table public.%I enable row level security', p_table);
  execute format('drop policy if exists "owner" on public.%I', p_table);
  execute format(
    'create policy "owner" on public.%I for all to authenticated
       using ((select auth.user_id())::uuid = user_id)
       with check ((select auth.user_id())::uuid = user_id)', p_table);
  execute format('revoke all on public.%I from public, anonymous, authenticated', p_table);
  execute format('grant select, insert, update on public.%I to authenticated', p_table);
  execute format('create or replace trigger assign_rev before insert or update on public.%I
                  for each row execute function public.assign_rev()', p_table);
  execute format('create unique index if not exists %I on public.%I (user_id, rev)',
                 p_table || '_user_rev', p_table);
end $$;

---------------------------------------------------------------------------------------------
-- First synced entities
---------------------------------------------------------------------------------------------

-- Quick captures: the unsorted inbox. Phases 2 and 3 turn these into tasks and notes.
create table public.captures (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  body text not null check (length(btrim(body)) between 1 and 10000),
  captured_at timestamptz not null,
  archived_at timestamptz
);

-- One row per owner. Its id is the owner's id, so two devices starting offline agree on it.
create table public.preferences (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  display_name text not null default '' check (length(display_name) <= 80),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  accent text not null default 'rhododendron',
  currency text not null default 'NPR' check (currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'Asia/Kathmandu',
  date_format text not null default 'day-month' check (date_format in ('day-month', 'month-day', 'iso')),
  week_start smallint not null default 0 check (week_start between 0 and 6),
  overview_widgets jsonb not null default '[]' check (jsonb_typeof(overview_widgets) = 'array'),
  check (id = user_id)
);

create table public.devices (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  name text not null check (length(btrim(name)) between 1 and 80),
  platform text not null check (platform in ('web', 'macos', 'android')),
  last_seen_at timestamptz not null
);

select app_private.register_synced_table('captures', array['body', 'captured_at', 'archived_at', 'deleted_at']);
select app_private.register_synced_table('preferences', array['display_name', 'theme', 'accent', 'currency',
  'timezone', 'date_format', 'week_start', 'overview_widgets', 'deleted_at']);
select app_private.register_synced_table('devices', array['name', 'platform', 'last_seen_at', 'deleted_at']);

---------------------------------------------------------------------------------------------
-- Sync API. Both functions run as the caller, so row level security always applies.
---------------------------------------------------------------------------------------------

create function public.sync_check_owner(p_owner uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare uid uuid := (auth.user_id())::uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  -- Guards against a device sending one account's data under another account's session.
  if uid is distinct from p_owner then
    raise exception 'signed in as a different user' using errcode = '28000';
  end if;
  return uid;
end $$;

-- Applies one change and returns 'applied' or 'conflict'. A field is in conflict when the
-- device edited it without having seen the server's current value. The newest edit is kept
-- and the other value goes to record_history.
create function public.sync_apply(p_uid uuid, p_mutation jsonb) returns text
language plpgsql set search_path = '' as $$
declare
  v_entity text := p_mutation ->> 'entity';
  v_id uuid := (p_mutation ->> 'record_id')::uuid;
  v_patch jsonb := p_mutation -> 'patch';
  v_base jsonb := p_mutation -> 'base';
  -- A device with a fast clock must not win every future conflict.
  v_edited timestamptz := least((p_mutation ->> 'edited_at')::timestamptz, now());
  v_fields text[];
  v_current jsonb;
  v_write jsonb := '{}';
  v_lost jsonb := '{}';
  v_kept jsonb := '{}';
  v_times jsonb;
  v_columns text;
  v_key text;
begin
  select fields into v_fields from public.sync_entities where name = v_entity;
  if v_fields is null then
    raise exception 'unknown entity %', v_entity using errcode = '22023';
  end if;
  if v_id is null or v_edited is null or jsonb_typeof(v_patch) is distinct from 'object' then
    raise exception 'malformed change' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(v_patch) loop
    if not v_key = any (v_fields) then
      raise exception 'field % of % cannot be written', v_key, v_entity using errcode = '22023';
    end if;
  end loop;

  execute format('select to_jsonb(t) from public.%I t where id = $1 for update', v_entity)
    into v_current using v_id;

  select coalesce(jsonb_object_agg(k, v_edited), '{}') into v_times from jsonb_object_keys(v_patch) k;

  if v_current is null then
    v_write := v_patch || jsonb_build_object(
      'id', v_id, 'user_id', p_uid, 'updated_at', v_edited, 'field_times', v_times);
    select string_agg(quote_ident(k), ', ') into v_columns from jsonb_object_keys(v_write) k;
    execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1)',
                   v_entity, v_columns) using v_write;
    return 'applied';
  end if;

  -- Round-trip through the row type so that equal values also compare as equal
  -- ("...Z" and "...+00:00", for example).
  execute format('select to_jsonb(jsonb_populate_record(null::public.%I, $1))', v_entity)
    into v_write using v_patch;
  select coalesce(jsonb_object_agg(k, v_write -> k), '{}') into v_patch from jsonb_object_keys(v_patch) k;
  if jsonb_typeof(v_base) = 'object' then
    execute format('select to_jsonb(jsonb_populate_record(null::public.%I, $1))', v_entity)
      into v_write using v_base;
    select coalesce(jsonb_object_agg(k, v_write -> k), '{}') into v_base from jsonb_object_keys(v_base) k;
  else
    v_base := '{}';
  end if;

  v_write := '{}';
  v_times := v_current -> 'field_times';
  for v_key in select jsonb_object_keys(v_patch) loop
    if v_patch -> v_key = v_current -> v_key then
      null; -- both sides already agree
    elsif v_base ? v_key and v_base -> v_key = v_current -> v_key then
      v_write := v_write || jsonb_build_object(v_key, v_patch -> v_key);
    elsif v_edited >= coalesce((v_times ->> v_key)::timestamptz, (v_current ->> 'created_at')::timestamptz) then
      v_write := v_write || jsonb_build_object(v_key, v_patch -> v_key);
      v_lost := v_lost || jsonb_build_object(v_key, v_current -> v_key);
      v_kept := v_kept || jsonb_build_object(v_key, v_patch -> v_key);
    else
      v_lost := v_lost || jsonb_build_object(v_key, v_patch -> v_key);
      v_kept := v_kept || jsonb_build_object(v_key, v_current -> v_key);
    end if;
  end loop;

  if v_write <> '{}' then
    select string_agg(format('%1$I = r.%1$I', k), ', ') into v_columns from jsonb_object_keys(v_write) k;
    select v_times || jsonb_object_agg(k, v_edited) into v_times from jsonb_object_keys(v_write) k;
    execute format('update public.%1$I t set %2$s, field_times = $2, updated_at = greatest(t.updated_at, $3)
                    from jsonb_populate_record(null::public.%1$I, $1) r where t.id = $4',
                   v_entity, v_columns) using v_write, v_times, v_edited, v_id;
  end if;

  if v_lost <> '{}' then
    insert into public.record_history (user_id, entity, record_id, mutation_id, lost_values, kept_values)
    values (p_uid, v_entity, v_id, (p_mutation ->> 'mutation_id')::uuid, v_lost, v_kept);
    return 'conflict';
  end if;
  return 'applied';
end $$;

-- p_mutations: [{ mutation_id, entity, record_id, patch, base, edited_at }], oldest first.
-- Returns one result per change: { mutation_id, status, row?, error? } where status is
-- applied, duplicate, conflict (settled, loser kept in history) or rejected.
-- p_epoch is the database copy the device last synced with, if any.
create function public.sync_push(p_owner uuid, p_mutations jsonb, p_epoch uuid default null) returns jsonb
language plpgsql set search_path = '' as $$
declare
  uid uuid := public.sync_check_owner(p_owner);
  m jsonb;
  v_status text;
  v_row jsonb;
  v_results jsonb := '[]';
begin
  if jsonb_typeof(p_mutations) is distinct from 'array' or jsonb_array_length(p_mutations) > 200 then
    raise exception 'expected an array of at most 200 changes' using errcode = '22023';
  end if;
  if p_epoch is distinct from (select epoch from public.sync_epoch) and p_epoch is not null then
    raise exception 'the database was restored' using errcode = '55000';
  end if;
  insert into public.sync_state (user_id) values (uid) on conflict do nothing;
  perform 1 from public.sync_state where user_id = uid for update;

  for m in select value from jsonb_array_elements(p_mutations) loop
    v_row := null;
    begin
      insert into public.sync_mutations (user_id, mutation_id)
      values (uid, (m ->> 'mutation_id')::uuid) on conflict do nothing;
      if found then
        v_status := public.sync_apply(uid, m);
      else
        v_status := 'duplicate';
      end if;
      execute format('select to_jsonb(t) from public.%I t where id = $1', m ->> 'entity')
        into v_row using (m ->> 'record_id')::uuid;
      v_results := v_results || jsonb_build_object('mutation_id', m -> 'mutation_id', 'status', v_status, 'row', v_row);
    exception
      -- Only problems with this one change. Anything else (a timeout, a deadlock) aborts the
      -- whole push so the device keeps everything and tries again.
      when data_exception or integrity_constraint_violation or insufficient_privilege then
        v_results := v_results || jsonb_build_object('mutation_id', m -> 'mutation_id', 'status', 'rejected', 'error', sqlerrm);
    end;
  end loop;
  return v_results;
end $$;

-- Everything that changed after p_cursor, oldest first.
create function public.sync_pull(p_owner uuid, p_cursor bigint, p_limit integer default 500) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := public.sync_check_owner(p_owner);
  v_limit integer := least(greatest(p_limit, 1), 1000);
  v_union text;
  v_result jsonb;
begin
  select string_agg(format(
    '(select %L::text as entity, t.rev, to_jsonb(t) as row from public.%I t
       where t.user_id = $1 and t.rev > $2 order by t.rev limit $3)', name, name), ' union all ')
    into v_union from public.sync_entities;

  execute format('
    with page as (select * from (%s) u order by rev limit $3)
    select jsonb_build_object(
      ''changes'', coalesce(jsonb_agg(jsonb_build_object(''entity'', entity, ''row'', row) order by rev), ''[]''),
      ''cursor'', coalesce(max(rev), $2),
      ''has_more'', count(*) = $3)
    from page', v_union) into v_result using uid, p_cursor, v_limit;

  return v_result || jsonb_build_object(
    'epoch', (select epoch from public.sync_epoch),
    'last_rev', coalesce((select last_rev from public.sync_state where user_id = uid), 0));
end $$;

revoke all on all functions in schema public from public, anonymous, authenticated;
grant execute on function public.assign_rev(), public.sync_check_owner(uuid), public.sync_apply(uuid, jsonb),
  public.sync_push(uuid, jsonb, uuid), public.sync_pull(uuid, bigint, integer) to authenticated;
