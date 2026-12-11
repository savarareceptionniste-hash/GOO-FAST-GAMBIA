-- YOUGO: transactional approval actions and append-only admin audit history.
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references public.profiles(id) on delete restrict,
  action text not null check (action in ('approval_status_changed')),
  entity_type text not null check (entity_type in ('driver_profile', 'vehicle')),
  entity_id uuid not null,
  previous_data jsonb not null,
  new_data jsonb not null,
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_logs_created_at_idx on public.admin_audit_logs (created_at desc);
create index if not exists admin_audit_logs_entity_idx on public.admin_audit_logs (entity_type, entity_id, created_at desc);
alter table public.admin_audit_logs enable row level security;
revoke all on table public.admin_audit_logs from anon;
revoke all on table public.admin_audit_logs from authenticated;
grant select on table public.admin_audit_logs to authenticated;
drop policy if exists admin_audit_logs_read_admin on public.admin_audit_logs;
create policy admin_audit_logs_read_admin on public.admin_audit_logs for select to authenticated using ((select private.is_admin()));
create or replace function public.admin_set_approval(p_entity_type text,p_entity_id uuid,p_new_status text,p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_actor uuid := auth.uid(); v_previous jsonb; v_new jsonb; v_log_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if not (select private.is_admin()) then raise exception 'Administrator role required' using errcode = '42501'; end if;
  if p_entity_type not in ('driver_profile','vehicle') then raise exception 'Unsupported entity type' using errcode = '22023'; end if;
  if p_new_status not in ('approved','rejected','suspended') then raise exception 'Unsupported approval status' using errcode = '22023'; end if;
  if p_entity_id is null then raise exception 'Entity ID is required' using errcode = '22023'; end if;
  if p_entity_type = 'driver_profile' then
    select to_jsonb(dp) into v_previous from public.driver_profiles dp where dp.id=p_entity_id for update;
    if v_previous is null then raise exception 'Driver profile not found' using errcode = 'P0002'; end if;
    update public.driver_profiles set approval_status=p_new_status,
      availability=case when p_new_status in ('rejected','suspended') then 'offline' else availability end,
      updated_at=now() where id=p_entity_id returning to_jsonb(public.driver_profiles.*) into v_new;
  else
    select to_jsonb(v) into v_previous from public.vehicles v where v.id=p_entity_id for update;
    if v_previous is null then raise exception 'Vehicle not found' using errcode = 'P0002'; end if;
    update public.vehicles set approval_status=p_new_status,updated_at=now()
      where id=p_entity_id returning to_jsonb(public.vehicles.*) into v_new;
  end if;
  insert into public.admin_audit_logs(actor_user_id,action,entity_type,entity_id,previous_data,new_data,reason)
  values(v_actor,'approval_status_changed',p_entity_type,p_entity_id,v_previous,v_new,nullif(trim(coalesce(p_reason,'')),'')) returning id into v_log_id;
  return jsonb_build_object('entity_type',p_entity_type,'entity_id',p_entity_id,'previous_data',v_previous,'new_data',v_new,'audit_log_id',v_log_id);
end;
$function$;
revoke all on function public.admin_set_approval(text,uuid,text,text) from public;
revoke all on function public.admin_set_approval(text,uuid,text,text) from anon;
grant execute on function public.admin_set_approval(text,uuid,text,text) to authenticated;
