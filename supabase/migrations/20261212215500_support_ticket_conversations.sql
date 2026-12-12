-- YOUGO support ticket conversations
-- Keeps existing incident reports and adds threaded customer/staff messages.

alter table public.incident_reports alter column ride_id drop not null;

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  incident_report_id uuid not null references public.incident_reports(id) on delete cascade,
  author_user_id uuid not null references public.profiles(id) on delete restrict,
  author_role text not null check (author_role in ('customer','staff')),
  message text not null check (length(trim(message)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index support_messages_ticket_created_idx on public.support_messages (incident_report_id, created_at);
create index incident_reports_reporter_created_idx on public.incident_reports (reporter_user_id, created_at desc);

alter table public.support_messages enable row level security;

drop policy if exists incidents_insert_reporter on public.incident_reports;
create policy incidents_insert_reporter on public.incident_reports for insert to authenticated
with check (
  reporter_user_id = (select auth.uid())
  and status = 'open'
  and (ride_id is null or exists (
    select 1 from public.rides r where r.id = ride_id and r.passenger_user_id = (select auth.uid())
  ))
);

drop policy if exists incidents_update_admin on public.incident_reports;
create policy incidents_update_admin on public.incident_reports for update to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists support_messages_read_customer_or_admin on public.support_messages;
create policy support_messages_read_customer_or_admin on public.support_messages for select to authenticated
using (
  (select private.is_admin())
  or exists (
    select 1 from public.incident_reports ir
    where ir.id = incident_report_id and ir.reporter_user_id = (select auth.uid())
  )
);

drop policy if exists support_messages_insert_customer_or_staff on public.support_messages;
create policy support_messages_insert_customer_or_staff on public.support_messages for insert to authenticated
with check (
  author_user_id = (select auth.uid())
  and (
    (author_role = 'customer' and exists (
      select 1 from public.incident_reports ir
      where ir.id = incident_report_id and ir.reporter_user_id = (select auth.uid())
    ))
    or (author_role = 'staff' and (select private.is_admin()))
  )
);

revoke insert, update, delete on public.incident_reports from authenticated;
grant select on public.incident_reports to authenticated;
grant insert (ride_id, reporter_user_id, category, description) on public.incident_reports to authenticated;
grant update (status) on public.incident_reports to authenticated;

revoke all on public.support_messages from anon, authenticated;
grant select, insert on public.support_messages to authenticated;
