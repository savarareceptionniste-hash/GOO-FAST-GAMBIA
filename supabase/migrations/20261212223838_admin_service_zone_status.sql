create or replace function public.admin_set_service_zone_status(
  p_zone_id uuid,
  p_is_active boolean,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_previous jsonb;
  v_new jsonb;
  v_log_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not (select private.is_admin()) then
    raise exception 'Administrator role required' using errcode = '42501';
  end if;
  if p_zone_id is null or p_is_active is null then
    raise exception 'Zone ID and active state are required' using errcode = '22023';
  end if;
  select to_jsonb(z) into v_previous
  from public.service_zones z
  where z.id = p_zone_id
  for update;
  if v_previous is null then
    raise exception 'Service zone not found' using errcode = 'P0002';
  end if;
  if (v_previous ->> 'is_active')::boolean = p_is_active then
    return jsonb_build_object('zone_id', p_zone_id, 'is_active', p_is_active, 'changed', false);
  end if;
  update public.service_zones
    set is_active = p_is_active
    where id = p_zone_id
    returning to_jsonb(public.service_zones.*) into v_new;
  insert into public.admin_audit_logs(actor_user_id, action, entity_type, entity_id, previous_data, new_data, reason)
  values(v_actor, 'service_zone_status_changed', 'service_zone', p_zone_id, v_previous, v_new,
    nullif(trim(coalesce(p_reason, '')), '')) returning id into v_log_id;
  return jsonb_build_object('zone_id', p_zone_id, 'previous_data', v_previous, 'new_data', v_new, 'audit_log_id', v_log_id, 'changed', true);
end;
$function$;

revoke all on function public.admin_set_service_zone_status(uuid, boolean, text) from public;
revoke all on function public.admin_set_service_zone_status(uuid, boolean, text) from anon;
grant execute on function public.admin_set_service_zone_status(uuid, boolean, text) to authenticated;
