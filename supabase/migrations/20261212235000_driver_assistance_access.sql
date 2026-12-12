alter table public.support_messages
  drop constraint if exists support_messages_author_role_check;
alter table public.support_messages
  add constraint support_messages_author_role_check
  check (author_role = any (array['customer'::text, 'driver'::text, 'staff'::text]));

drop policy if exists incidents_insert_driver on public.incident_reports;
create policy incidents_insert_driver
on public.incident_reports
for insert
to authenticated
with check (
  reporter_user_id = (select auth.uid())
  and status = 'open'
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.account_role = 'driver'
  )
  and exists (
    select 1 from public.driver_profiles dp
    where dp.user_id = (select auth.uid())
      and (
        ride_id is null
        or exists (
          select 1 from public.rides r
          where r.id = incident_reports.ride_id
            and r.assigned_driver_profile_id = dp.id
        )
      )
  )
);

drop policy if exists support_messages_insert_customer_or_staff on public.support_messages;
create policy support_messages_insert_customer_driver_or_staff
on public.support_messages
for insert
to authenticated
with check (
  author_user_id = (select auth.uid())
  and (
    (
      author_role = 'customer'
      and exists (
        select 1 from public.incident_reports ir
        where ir.id = support_messages.incident_report_id
          and ir.reporter_user_id = (select auth.uid())
      )
    )
    or
    (
      author_role = 'driver'
      and exists (
        select 1
        from public.incident_reports ir
        join public.profiles p on p.id = (select auth.uid())
        join public.driver_profiles dp on dp.user_id = p.id
        where ir.id = support_messages.incident_report_id
          and ir.reporter_user_id = p.id
          and p.account_role = 'driver'
      )
    )
    or
    (
      author_role = 'staff'
      and (select private.is_admin())
    )
  )
);
