-- The roles that requests run as, and how the database knows who is asking.
--
-- The server connects as the database's owner, then switches to "authenticated" for every request
-- about your data. That role can only see rows that belong to the user in request.jwt.claims.
-- Safe to run more than once: restoring a backup into a new database runs it first.
do $$ begin
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname = 'anonymous') then create role anonymous nologin; end if;
end $$;
grant authenticated, anonymous to current_user;

create schema if not exists auth;
grant usage on schema auth to authenticated, anonymous;
create or replace function auth.user_id() returns text language sql stable
as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub' $$;
