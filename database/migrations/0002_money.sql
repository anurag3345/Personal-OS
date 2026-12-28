-- Money: accounts, income and expenses.

-- Some records must not be settled by "newest edit wins". For these the server keeps what it
-- has, and the other value waits in record_history until the owner picks one.
alter table public.sync_entities add column ask_on_conflict boolean not null default false;
alter table public.record_history add column reviewed_at timestamptz;
grant update (reviewed_at) on public.record_history to authenticated;

create or replace function public.sync_apply(p_uid uuid, p_mutation jsonb) returns text
language plpgsql set search_path = '' as $$
declare
  v_entity text := p_mutation ->> 'entity';
  v_id uuid := (p_mutation ->> 'record_id')::uuid;
  v_patch jsonb := p_mutation -> 'patch';
  v_base jsonb := p_mutation -> 'base';
  -- A device with a fast clock must not win every future conflict.
  v_edited timestamptz := least((p_mutation ->> 'edited_at')::timestamptz, now());
  v_fields text[];
  v_ask boolean;
  v_current jsonb;
  v_write jsonb := '{}';
  v_lost jsonb := '{}';
  v_kept jsonb := '{}';
  v_times jsonb;
  v_columns text;
  v_key text;
begin
  select fields, ask_on_conflict into v_fields, v_ask from public.sync_entities where name = v_entity;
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
    elsif not v_ask and v_edited >= coalesce((v_times ->> v_key)::timestamptz, (v_current ->> 'created_at')::timestamptz) then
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

create table public.accounts (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  name text not null check (length(btrim(name)) between 1 and 60),
  kind text not null check (kind in ('cash', 'bank', 'esewa', 'khalti', 'wallet', 'other')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  opening_balance numeric(14, 2) not null default 0,
  archived_at timestamptz,
  unique (id, user_id)
);

create table public.transactions (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  account_id uuid not null,
  kind text not null check (kind in ('income', 'expense')),
  amount numeric(14, 2) not null check (amount > 0),
  category text not null check (category ~ '^[a-z_]{1,40}$'),
  occurred_on date not null,
  note text not null default '' check (length(note) <= 500),
  -- Includes the owner, so a transaction can never point at someone else's account.
  foreign key (account_id, user_id) references public.accounts (id, user_id)
);
create index transactions_account on public.transactions (account_id, user_id);

select app_private.register_synced_table('accounts', array['name', 'kind', 'currency', 'opening_balance',
  'archived_at', 'deleted_at']);
select app_private.register_synced_table('transactions', array['account_id', 'kind', 'amount', 'category',
  'occurred_on', 'note', 'deleted_at']);
update public.sync_entities set ask_on_conflict = true where name in ('accounts', 'transactions');
