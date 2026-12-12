create or replace function public.admin_set_approval(p_entity_type text,p_entity_id uuid,p_new_status text,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_actor uuid:=auth.uid(); v_previous jsonb; v_new jsonb; v_log_id uuid; v_driver_id uuid; v_missing integer;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not (select private.is_admin()) then raise exception 'Administrator role required' using errcode='42501'; end if;
 if p_entity_type not in ('driver_profile','vehicle') then raise exception 'Unsupported entity type' using errcode='22023'; end if;
 if p_new_status not in ('approved','rejected','suspended') then raise exception 'Unsupported approval status' using errcode='22023'; end if;
 if p_entity_id is null then raise exception 'Entity ID is required' using errcode='22023'; end if;
 if p_new_status='approved' and p_entity_type='driver_profile' then
  select count(distinct document_type) into v_missing from public.driver_documents where entity_type='driver_profile' and entity_id=p_entity_id and review_status='approved' and document_type in ('driver_licence','national_id');
  if v_missing<2 then raise exception 'Driver approval requires approved driver licence and national ID documents' using errcode='23514'; end if;
  if not exists(
   select 1 from public.profiles p join public.driver_profiles dp on dp.user_id=p.id
   where dp.id=p_entity_id and nullif(trim(p.full_name),'') is not null
    and nullif(trim(p.phone),'') is not null and nullif(trim(p.address),'') is not null
    and nullif(trim(dp.licence_number),'') is not null and nullif(trim(dp.service_area),'') is not null
    and dp.application_submitted_at is not null
  ) then raise exception 'Driver application is incomplete: name, phone, address, licence, service area and submission are required' using errcode='23514'; end if;
 elsif p_new_status='approved' and p_entity_type='vehicle' then
  select v.driver_profile_id into v_driver_id from public.vehicles v where v.id=p_entity_id;
  if v_driver_id is null then raise exception 'Vehicle not found' using errcode='P0002'; end if;
  select count(distinct document_type) into v_missing from public.driver_documents where entity_type='vehicle' and entity_id=p_entity_id and review_status='approved' and document_type in ('vehicle_registration','vehicle_insurance');
  if v_missing<2 then raise exception 'Vehicle approval requires approved registration and insurance documents' using errcode='23514'; end if;
 end if;
 if p_entity_type='driver_profile' then
  select to_jsonb(dp) into v_previous from public.driver_profiles dp where dp.id=p_entity_id for update;
  if v_previous is null then raise exception 'Driver profile not found' using errcode='P0002'; end if;
  update public.driver_profiles set approval_status=p_new_status,availability=case when p_new_status in ('rejected','suspended') then 'offline' else availability end,updated_at=now() where id=p_entity_id returning to_jsonb(public.driver_profiles.*) into v_new;
 else
  select to_jsonb(v) into v_previous from public.vehicles v where v.id=p_entity_id for update;
  if v_previous is null then raise exception 'Vehicle not found' using errcode='P0002'; end if;
  update public.vehicles set approval_status=p_new_status,updated_at=now() where id=p_entity_id returning to_jsonb(public.vehicles.*) into v_new;
 end if;
 insert into public.admin_audit_logs(actor_user_id,action,entity_type,entity_id,previous_data,new_data,reason) values(v_actor,'approval_status_changed',p_entity_type,p_entity_id,v_previous,v_new,nullif(trim(coalesce(p_reason,'')),'')) returning id into v_log_id;
 return jsonb_build_object('entity_type',p_entity_type,'entity_id',p_entity_id,'previous_data',v_previous,'new_data',v_new,'audit_log_id',v_log_id);
end;$function$;
revoke all on function public.admin_set_approval(text,uuid,text,text) from public,anon;
grant execute on function public.admin_set_approval(text,uuid,text,text) to authenticated;