-- Harden YOUGO approval operations: invoker RPC + admin-only UPDATE policies + private audit trigger.
create policy admin_manage_driver_profiles on public.driver_profiles for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_manage_vehicles on public.vehicles for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create or replace function private.log_admin_approval_change()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if auth.uid() is null or not (select private.is_admin()) then
    raise exception 'Administrator role required' using errcode = '42501';
  end if;
  insert into public.admin_audit_logs(actor_user_id,action,entity_type,entity_id,previous_data,new_data,reason)
  values(auth.uid(),'approval_status_changed',
    case when tg_table_name='driver_profiles' then 'driver_profile' else 'vehicle' end,
    new.id,to_jsonb(old),to_jsonb(new),
    nullif(trim(coalesce(current_setting('app.yougo_admin_reason',true),'')),''));
  return new;
end;
$function$;
revoke all on function private.log_admin_approval_change() from public;
revoke all on function private.log_admin_approval_change() from anon, authenticated;
drop trigger if exists audit_driver_approval_status on public.driver_profiles;
create trigger audit_driver_approval_status after update of approval_status on public.driver_profiles
  for each row when (old.approval_status is distinct from new.approval_status)
  execute function private.log_admin_approval_change();
drop trigger if exists audit_vehicle_approval_status on public.vehicles;
create trigger audit_vehicle_approval_status after update of approval_status on public.vehicles
  for each row when (old.approval_status is distinct from new.approval_status)
  execute function private.log_admin_approval_change();

create or replace function public.admin_set_approval(p_entity_type text,p_entity_id uuid,p_new_status text,p_reason text default null)
returns jsonb language plpgsql security invoker set search_path = '' as $function$
declare v_actor uuid:=auth.uid(); v_previous jsonb; v_new jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not (select private.is_admin()) then raise exception 'Administrator role required' using errcode='42501'; end if;
  if p_entity_type not in ('driver_profile','vehicle') then raise exception 'Unsupported entity type' using errcode='22023'; end if;
  if p_new_status not in ('approved','rejected','suspended') then raise exception 'Unsupported approval status' using errcode='22023'; end if;
  if p_entity_id is null then raise exception 'Entity ID is required' using errcode='22023'; end if;
  perform set_config('app.yougo_admin_reason',coalesce(p_reason,''),true);
  if p_entity_type='driver_profile' then
    select to_jsonb(dp) into v_previous from public.driver_profiles dp where dp.id=p_entity_id for update;
    if v_previous is null then raise exception 'Driver profile not found' using errcode='P0002'; end if;
    update public.driver_profiles as dp set approval_status=p_new_status,
      availability=case when p_new_status in ('rejected','suspended') then 'offline' else dp.availability end,
      updated_at=now() where dp.id=p_entity_id returning to_jsonb(dp) into v_new;
  else
    select to_jsonb(v) into v_previous from public.vehicles v where v.id=p_entity_id for update;
    if v_previous is null then raise exception 'Vehicle not found' using errcode='P0002'; end if;
    update public.vehicles as v set approval_status=p_new_status,updated_at=now()
      where v.id=p_entity_id returning to_jsonb(v) into v_new;
  end if;
  return jsonb_build_object('entity_type',p_entity_type,'entity_id',p_entity_id,'previous_data',v_previous,'new_data',v_new);
end;
$function$;
revoke all on function public.admin_set_approval(text,uuid,text,text) from public;
revoke all on function public.admin_set_approval(text,uuid,text,text) from anon;
grant execute on function public.admin_set_approval(text,uuid,text,text) to authenticated;
