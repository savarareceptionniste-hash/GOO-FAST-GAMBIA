alter table public.profiles add column if not exists date_of_birth date, add column if not exists address text;
alter table public.driver_profiles add column if not exists licence_number text, add column if not exists service_area text, add column if not exists application_submitted_at timestamptz;
create table if not exists public.driver_documents (
 id uuid primary key default gen_random_uuid(),
 driver_profile_id uuid not null references public.driver_profiles(id) on delete cascade,
 entity_type text not null check (entity_type in ('driver_profile','vehicle')),
 entity_id uuid not null,
 document_type text not null check (document_type in ('driver_licence','national_id','vehicle_registration','vehicle_insurance')),
 storage_path text not null unique,
 mime_type text not null check (mime_type in ('image/jpeg','image/png','application/pdf')),
 review_status text not null default 'pending' check (review_status in ('pending','approved','rejected')),
 reviewed_by uuid references public.profiles(id) on delete set null,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 constraint driver_documents_entity_consistency check (
  (entity_type='driver_profile' and entity_id=driver_profile_id and document_type in ('driver_licence','national_id'))
  or (entity_type='vehicle' and document_type in ('vehicle_registration','vehicle_insurance'))
 )
);
create index if not exists driver_documents_driver_idx on public.driver_documents(driver_profile_id,created_at desc);
create index if not exists driver_documents_entity_idx on public.driver_documents(entity_type,entity_id);
alter table public.driver_documents enable row level security;
revoke all on public.driver_documents from anon,authenticated;
grant select on public.driver_documents to authenticated;
create policy driver_documents_read_owner_or_admin on public.driver_documents for select to authenticated
using ((select private.is_admin()) or exists(select 1 from public.driver_profiles dp where dp.id=driver_documents.driver_profile_id and dp.user_id=(select auth.uid())));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('yougo-driver-documents','yougo-driver-documents',false,10485760,array['image/jpeg','image/png','application/pdf'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['image/jpeg','image/png','application/pdf'];
create policy yougo_driver_docs_upload_own on storage.objects for insert to authenticated
with check(bucket_id='yougo-driver-documents' and (storage.foldername(name))[1]=(select auth.uid())::text and lower(storage.extension(name)) in ('jpg','jpeg','png','pdf'));
create policy yougo_driver_docs_read_owner_or_admin on storage.objects for select to authenticated
using(bucket_id='yougo-driver-documents' and ((storage.foldername(name))[1]=(select auth.uid())::text or (select private.is_admin())));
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
  if not exists(select 1 from public.profiles p join public.driver_profiles dp on dp.user_id=p.id where dp.id=p_entity_id and nullif(trim(p.full_name),'') is not null and nullif(trim(p.phone),'') is not null) then
   raise exception 'Driver approval requires full name and phone number' using errcode='23514';
  end if;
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
