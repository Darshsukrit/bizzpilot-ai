-- Local development roles & auth policies
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'auth' and tablename = 'users' and policyname = 'bizpilot_authz_read') then
    create policy bizpilot_authz_read on auth.users for select to bizpilot_authz using (true);
  end if;
end $$;
