-- SYNTHETIC ONLY. Never apply to Supabase or an existing database.
create role anon nologin;
create role authenticated nologin;
create role bizpilot_test_client login noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
grant authenticated,anon to bizpilot_test_client;
create schema auth;
create table auth.users(id uuid primary key,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
revoke all on schema auth from public;
revoke all on auth.users from public;
revoke all on function auth.uid() from public;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
-- This fixture simulates a JWT-verified PostgREST session. The test login is never an application credential.
