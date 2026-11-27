-- Stage 4: Business Invitations (Forward-Only Migration)
-- Adds app_private.business_invitations with FORCE RLS and authenticated RPCs in bizpilot_api.

begin;

create table app_private.business_invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references app_private.businesses(id),
  email text not null check (length(btrim(email)) between 3 and 320),
  role text not null check (role in ('admin', 'member')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  token_hash text not null unique,
  invited_by uuid not null,
  accepted_by uuid,
  version integer not null default 1 check (version > 0),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, invited_by) references app_private.business_memberships(business_id, user_id)
);

create index business_invitations_biz_status on app_private.business_invitations (business_id, status, created_at desc);
create unique index business_invitations_pending_email on app_private.business_invitations (business_id, lower(email)) where status = 'pending';

alter table app_private.business_invitations enable row level security;
alter table app_private.business_invitations force row level security;
revoke all on app_private.business_invitations from public, anon, authenticated;
grant select, insert, update on app_private.business_invitations to bizpilot_command;

create policy business_invitations_select on app_private.business_invitations
  for select to bizpilot_command
  using (app_private.actor_role(business_id) in ('owner', 'admin'));

create policy business_invitations_insert on app_private.business_invitations
  for insert to bizpilot_command
  with check (app_private.actor_role(business_id) in ('owner', 'admin'));

create policy business_invitations_update on app_private.business_invitations
  for update to bizpilot_command
  using (
    app_private.actor_role(business_id) in ('owner', 'admin')
    or (status = 'pending' and lower(email) = lower(btrim(coalesce(auth.jwt() ->> 'email', ''))))
  )
  with check (
    app_private.actor_role(business_id) in ('owner', 'admin')
    or (lower(email) = lower(btrim(coalesce(auth.jwt() ->> 'email', ''))))
  );

create policy business_invitations_select_invitee on app_private.business_invitations
  for select to bizpilot_command
  using (lower(email) = lower(btrim(coalesce(auth.jwt() ->> 'email', ''))));

create policy membership_accept_invite on app_private.business_memberships
  for insert to bizpilot_command
  with check (
    user_id = auth.uid()
    and role in ('admin', 'member')
    and exists (
      select 1 from app_private.business_invitations i
      where i.business_id = business_id
        and lower(i.email) = lower(btrim(coalesce(auth.jwt() ->> 'email', '')))
        and i.status = 'pending'
        and i.expires_at > now()
    )
  );

-- Extend bizpilot_api.projection_rows / read_records support via dedicated safe list RPC
create function bizpilot_api.list_business_invitations(
  p_business_id uuid,
  p_limit integer default 50
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_role text;
  v_items jsonb;
begin
  if auth.uid() is null then
    perform app_private.fail('UNAUTHENTICATED');
  end if;
  v_role := app_private.actor_role(p_business_id);
  if v_role not in ('owner', 'admin') then
    perform app_private.fail('FORBIDDEN');
  end if;

  -- Mark expired pending invitations lazily
  update app_private.business_invitations
  set status = 'expired', version = version + 1, updated_at = now()
  where business_id = p_business_id and status = 'pending' and expires_at <= now();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id,
    'businessId', i.business_id,
    'email', i.email,
    'role', i.role,
    'status', i.status,
    'invitedBy', i.invited_by,
    'version', i.version,
    'expiresAt', i.expires_at,
    'acceptedAt', i.accepted_at,
    'revokedAt', i.revoked_at,
    'createdAt', i.created_at
  ) order by i.created_at desc), '[]'::jsonb)
  into v_items
  from (
    select * from app_private.business_invitations
    where business_id = p_business_id
    order by created_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 100))
  ) i;

  return jsonb_build_object('items', v_items);
end $$;
alter function bizpilot_api.list_business_invitations(uuid, integer) owner to bizpilot_command;
revoke all on function bizpilot_api.list_business_invitations(uuid, integer) from public, anon, authenticated;
grant execute on function bizpilot_api.list_business_invitations(uuid, integer) to authenticated;

create function bizpilot_api.create_business_invitation(
  p_business_id uuid,
  p_input jsonb,
  p_request_id uuid,
  p_idempotency_key uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_actor_role text;
  v_email text;
  v_role text;
  v_token text;
  v_hash text;
  v_id uuid := gen_random_uuid();
  v_expires timestamptz := now() + interval '7 days';
  v_existing jsonb;
begin
  if v_actor is null then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED');
  end if;
  v_actor_role := app_private.actor_role(p_business_id);
  if v_actor_role not in ('owner', 'admin') then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;

  v_email := lower(btrim(coalesce(p_input->>'email', '')));
  v_role := coalesce(p_input->>'role', 'member');
  if length(v_email) < 3 or length(v_email) > 320 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR');
  end if;
  if v_role not in ('admin', 'member') then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR');
  end if;
  if v_role = 'admin' and v_actor_role <> 'owner' then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;

  select result into v_existing from app_private.idempotency_records
  where business_id = p_business_id and actor_user_id = v_actor and operation = 'create_business_invitation' and key = p_idempotency_key and status = 'committed';
  if v_existing is not null then
    return v_existing || jsonb_build_object('replayed', true);
  end if;

  update app_private.business_invitations
  set status = 'expired', version = version + 1, updated_at = now()
  where business_id = p_business_id and status = 'pending' and expires_at <= now();

  if exists (
    select 1 from app_private.business_invitations
    where business_id = p_business_id and lower(email) = v_email and status = 'pending'
  ) then
    return jsonb_build_object('ok', false, 'code', 'CONFLICT');
  end if;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

  insert into app_private.business_invitations (
    id, business_id, email, role, status, token_hash, invited_by, expires_at
  ) values (
    v_id, p_business_id, v_email, v_role, 'pending', v_hash, v_actor, v_expires
  );

  v_existing := jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'object_id', v_id,
    'data', jsonb_build_object(
      'id', v_id,
      'businessId', p_business_id,
      'email', v_email,
      'role', v_role,
      'status', 'pending',
      'expiresAt', v_expires,
      'inviteToken', v_token,
      'version', 1
    )
  );

  insert into app_private.idempotency_records (business_id, actor_user_id, operation, key, request_hash, status, result)
  values (
    p_business_id,
    v_actor,
    'create_business_invitation',
    p_idempotency_key,
    encode(extensions.digest(p_input::text, 'sha256'), 'hex'),
    'committed',
    v_existing
  )
  on conflict do nothing;

  return v_existing;
end $$;
alter function bizpilot_api.create_business_invitation(uuid, jsonb, uuid, uuid) owner to bizpilot_command;
revoke all on function bizpilot_api.create_business_invitation(uuid, jsonb, uuid, uuid) from public, anon, authenticated;
grant execute on function bizpilot_api.create_business_invitation(uuid, jsonb, uuid, uuid) to authenticated;

create function bizpilot_api.revoke_business_invitation(
  p_business_id uuid,
  p_invitation_id uuid,
  p_expected_version integer,
  p_request_id uuid,
  p_idempotency_key uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_inv app_private.business_invitations;
  v_res jsonb;
begin
  if v_actor is null then return jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED'); end if;
  if app_private.actor_role(p_business_id) not in ('owner', 'admin') then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;

  select * into v_inv from app_private.business_invitations
  where business_id = p_business_id and id = p_invitation_id for update;
  if v_inv.id is null then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  if v_inv.version <> p_expected_version or v_inv.status <> 'pending' then
    return jsonb_build_object('ok', false, 'code', 'CONFLICT');
  end if;

  update app_private.business_invitations
  set status = 'revoked', revoked_at = now(), version = version + 1, updated_at = now()
  where id = v_inv.id and business_id = p_business_id;

  v_res := jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'object_id', v_inv.id,
    'data', jsonb_build_object('id', v_inv.id, 'businessId', p_business_id, 'status', 'revoked', 'version', v_inv.version + 1)
  );
  return v_res;
end $$;
alter function bizpilot_api.revoke_business_invitation(uuid, uuid, integer, uuid, uuid) owner to bizpilot_command;
revoke all on function bizpilot_api.revoke_business_invitation(uuid, uuid, integer, uuid, uuid) from public, anon, authenticated;
grant execute on function bizpilot_api.revoke_business_invitation(uuid, uuid, integer, uuid, uuid) to authenticated;

create function bizpilot_api.resend_business_invitation(
  p_business_id uuid,
  p_invitation_id uuid,
  p_expected_version integer,
  p_request_id uuid,
  p_idempotency_key uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_inv app_private.business_invitations;
  v_token text;
  v_hash text;
  v_expires timestamptz := now() + interval '7 days';
begin
  if v_actor is null then return jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED'); end if;
  if app_private.actor_role(p_business_id) not in ('owner', 'admin') then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;

  select * into v_inv from app_private.business_invitations
  where business_id = p_business_id and id = p_invitation_id for update;
  if v_inv.id is null then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  if v_inv.version <> p_expected_version or v_inv.status not in ('pending', 'expired') then
    return jsonb_build_object('ok', false, 'code', 'CONFLICT');
  end if;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

  update app_private.business_invitations
  set status = 'pending', token_hash = v_hash, expires_at = v_expires, version = version + 1, updated_at = now()
  where id = v_inv.id and business_id = p_business_id;

  return jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'object_id', v_inv.id,
    'data', jsonb_build_object(
      'id', v_inv.id,
      'businessId', p_business_id,
      'status', 'pending',
      'expiresAt', v_expires,
      'inviteToken', v_token,
      'version', v_inv.version + 1
    )
  );
end $$;
alter function bizpilot_api.resend_business_invitation(uuid, uuid, integer, uuid, uuid) owner to bizpilot_command;
revoke all on function bizpilot_api.resend_business_invitation(uuid, uuid, integer, uuid, uuid) from public, anon, authenticated;
grant execute on function bizpilot_api.resend_business_invitation(uuid, uuid, integer, uuid, uuid) to authenticated;

create function bizpilot_api.accept_business_invitation(
  p_token text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_email text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
  v_hash text;
  v_inv app_private.business_invitations;
begin
  if v_actor is null or length(v_email) < 3 then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED');
  end if;
  if p_token is null or length(btrim(p_token)) < 16 then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR');
  end if;

  v_hash := encode(extensions.digest(btrim(p_token), 'sha256'), 'hex');
  select * into v_inv from app_private.business_invitations
  where token_hash = v_hash for update;
  if v_inv.id is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if lower(v_inv.email) <> v_email then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if v_inv.status <> 'pending' or v_inv.expires_at <= now() then
    if v_inv.status = 'pending' and v_inv.expires_at <= now() then
      update app_private.business_invitations set status = 'expired', version = version + 1, updated_at = now() where id = v_inv.id;
    end if;
    return jsonb_build_object('ok', false, 'code', 'CONFLICT');
  end if;

  insert into app_private.business_memberships (business_id, user_id, role, status)
  values (v_inv.business_id, v_actor, v_inv.role, 'active')
  on conflict (business_id, user_id) do update
  set role = case when app_private.business_memberships.role = 'owner' then 'owner' else excluded.role end,
      status = 'active',
      version = app_private.business_memberships.version + 1,
      updated_at = now();

  update app_private.business_invitations
  set status = 'accepted', accepted_by = v_actor, accepted_at = now(), version = version + 1, updated_at = now()
  where id = v_inv.id;

  return jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'object_id', v_inv.id,
    'data', jsonb_build_object('businessId', v_inv.business_id, 'role', v_inv.role, 'status', 'accepted')
  );
end $$;
alter function bizpilot_api.accept_business_invitation(text) owner to bizpilot_command;
revoke all on function bizpilot_api.accept_business_invitation(text) from public, anon, authenticated;
grant execute on function bizpilot_api.accept_business_invitation(text) to authenticated;

commit;
