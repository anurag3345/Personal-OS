-- Deleting forever. A purge names one note, capture or journal entry whose content is gone for good. It syncs like
-- any other record, so every device removes its own copy, also one that was offline at the time.
create table public.purges (
  id uuid primary key,
  user_id uuid not null default (auth.user_id())::uuid,
  rev bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null,
  entity text not null check (entity in ('notes', 'captures', 'journal_entries')),
  record_id uuid not null
);
create index purges_record on public.purges (user_id, record_id);
select app_private.register_synced_table('purges', array['entity', 'record_id', 'deleted_at']);

-- Devices may not delete rows themselves, so this runs as the owner of the tables. It only ever
-- touches rows of the account that asked.
create function app_private.apply_purge() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.entity = 'notes' then
    update public.tasks set note_id = null, updated_at = greatest(updated_at, now()),
      field_times = field_times || jsonb_build_object('note_id', now())
      where note_id = new.record_id and user_id = new.user_id;
    delete from public.notes where id = new.record_id and user_id = new.user_id;
  elsif new.entity = 'captures' then
    delete from public.captures where id = new.record_id and user_id = new.user_id;
  else
    delete from public.journal_entries where id = new.record_id and user_id = new.user_id;
  end if;
  delete from public.record_history where record_id = new.record_id and user_id = new.user_id;
  return null;
end $$;
create trigger apply_purge after insert on public.purges
  for each row execute function app_private.apply_purge();

-- A device that has not heard of the purge may still send an edit. It must not bring the record back.
-- The name sorts before assign_rev, so a skipped row does not use up a revision.
create function app_private.absent_when_purged() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select from public.purges p where p.user_id = new.user_id and p.record_id = new.id) then
    return null;
  end if;
  return new;
end $$;
create trigger absent_when_purged before insert on public.notes
  for each row execute function app_private.absent_when_purged();
create trigger absent_when_purged before insert on public.captures
  for each row execute function app_private.absent_when_purged();
create trigger absent_when_purged before insert on public.journal_entries
  for each row execute function app_private.absent_when_purged();

-- Such a device may also send a task that belongs to the note. Keep the task, without the link.
create function app_private.drop_purged_note() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select from public.purges p where p.user_id = new.user_id and p.record_id = new.note_id) then
    new.note_id := null;
  end if;
  return new;
end $$;
create trigger drop_purged_note before insert or update on public.tasks
  for each row when (new.note_id is not null) execute function app_private.drop_purged_note();
