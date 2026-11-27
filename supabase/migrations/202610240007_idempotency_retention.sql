begin;

-- Retention removes the committed response and original request fingerprint while
-- retaining a minimal tombstone. Deleting the row would permit the same UUID to
-- execute a financial command again after 30 days.
create role bizpilot_maintenance nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema app_private to bizpilot_maintenance;
alter table app_private.idempotency_records drop constraint idempotency_records_status_check;
alter table app_private.idempotency_records add constraint idempotency_records_status_check check(status in ('started','committed','expired'));
drop policy idempotency_actor on app_private.idempotency_records;
create policy idempotency_actor on app_private.idempotency_records to bizpilot_command
  using(app_private.can_access(business_id) and actor_user_id=auth.uid()) with check(app_private.can_access(business_id) and actor_user_id=auth.uid());
create policy idempotency_maintenance on app_private.idempotency_records for all to bizpilot_maintenance
  -- The function owns the only maintenance execute path and selects only committed expired rows.
  using(true) with check(true);
grant select,update on app_private.idempotency_records to bizpilot_maintenance;

create function app_private.cleanup_expired_idempotency(p_limit integer default 100) returns integer
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare cutoff_at timestamptz:=clock_timestamp(); row_data record; cleaned integer:=0; tombstone_hash text;
begin
  if p_limit is null or p_limit not between 1 and 1000 then raise exception using message='VALIDATION_ERROR'; end if;
  for row_data in
    select id,business_id,actor_user_id,operation,key
    from app_private.idempotency_records
    where status='committed' and expires_at<=cutoff_at
    order by expires_at,id
    for update skip locked
    limit p_limit
  loop
    tombstone_hash:=encode(sha256(convert_to('expired:'||row_data.business_id::text||':'||row_data.actor_user_id::text||':'||row_data.operation||':'||row_data.key::text,'UTF8')),'hex');
    update app_private.idempotency_records
      set status='expired',result=null,request_hash=tombstone_hash
      where id=row_data.id;
    cleaned:=cleaned+1;
  end loop;
  return cleaned;
end $$;
alter function app_private.cleanup_expired_idempotency(integer) owner to bizpilot_maintenance;
revoke all on function app_private.cleanup_expired_idempotency(integer) from public,anon,authenticated,bizpilot_command;
grant execute on function app_private.cleanup_expired_idempotency(integer) to bizpilot_maintenance;
commit;
