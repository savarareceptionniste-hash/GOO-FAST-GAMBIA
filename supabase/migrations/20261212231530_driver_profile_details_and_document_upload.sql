revoke update (approval_status, availability, updated_at)
on table public.driver_profiles
from authenticated;

grant update (licence_number, service_area)
on table public.driver_profiles
to authenticated;

create policy "driver_profiles_update_own_details"
on public.driver_profiles
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

grant insert (
  driver_profile_id,
  entity_type,
  entity_id,
  document_type,
  storage_path,
  mime_type
)
on table public.driver_documents
to authenticated;

create policy "driver_documents_insert_own_pending"
on public.driver_documents
for insert
to authenticated
with check (
  review_status = 'pending'
  and reviewed_by is null
  and reviewed_at is null
  and exists (
    select 1
    from public.driver_profiles dp
    where dp.id = driver_documents.driver_profile_id
      and dp.user_id = (select auth.uid())
      and (
        (driver_documents.entity_type = 'driver_profile'
          and driver_documents.entity_id = dp.id
          and driver_documents.document_type in ('driver_licence', 'national_id'))
        or
        (driver_documents.entity_type = 'vehicle'
          and driver_documents.document_type in ('vehicle_registration', 'vehicle_insurance')
          and exists (
            select 1 from public.vehicles v
            where v.id = driver_documents.entity_id
              and v.driver_profile_id = dp.id
          ))
      )
  )
);
