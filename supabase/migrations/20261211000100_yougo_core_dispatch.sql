-- Yougo MVP V1.0: core ride, driver and dispatch schema
create extension if not exists pgcrypto;

create schema if not exists private;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  account_role text not null default 'passenger' check (account_role in ('passenger','driver','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.driver_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  approval_status text not null default 'pending' check (approval_status in ('pending','approved','rejected','suspended')),
  availability text not null default 'offline' check (availability in ('offline','online','on_trip')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  driver_profile_id uuid not null references public.driver_profiles(id) on delete cascade,
  category text not null check (category in ('car','tuk_tuk')),
  make text,
  model text,
  registration_number text not null unique,
  approval_status text not null default 'pending' check (approval_status in ('pending','approved','rejected','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.service_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.rides (
  id uuid primary key default gen_random_uuid(),
  passenger_user_id uuid not null references public.profiles(id),
  assigned_driver_profile_id uuid references public.driver_profiles(id),
  assigned_vehicle_id uuid references public.vehicles(id),
  vehicle_category text not null check (vehicle_category in ('car','tuk_tuk')),
  status text not null default 'requested' check (status in (
    'requested','searching','offered','assigned','driver_arriving','arrived',
    'in_progress','completed','cancelled_by_passenger','cancelled_by_driver',
    'no_driver_found','expired','incident_review'
  )),
  pickup_lat double precision not null check (pickup_lat between -90 and 90),
  pickup_lng double precision not null check (pickup_lng between -180 and 180),
  destination_lat double precision not null check (destination_lat between -90 and 90),
  destination_lng double precision not null check (destination_lng between -180 and 180),
  fare_estimate_gmd numeric(12,2) check (fare_estimate_gmd is null or fare_estimate_gmd >= 0),
  currency text not null default 'GMD' check (currency = 'GMD'),
  requested_at timestamptz not null default now(),
  assigned_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.driver_locations (
  driver_profile_id uuid primary key references public.driver_profiles(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_meters double precision check (accuracy_meters is null or accuracy_meters >= 0),
  recorded_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create table public.ride_offers (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  driver_profile_id uuid not null references public.driver_profiles(id),
  status text not null default 'pending' check (status in ('pending','accepted','rejected','expired','cancelled')),
  offered_at timestamptz not null default now(),
  expires_at timestamptz not null,
  responded_at timestamptz,
  unique (ride_id, driver_profile_id)
);

create table public.ride_events (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  actor_user_id uuid references public.profiles(id),
  event_type text not null,
  event_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.incident_reports (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  reporter_user_id uuid not null references public.profiles(id),
  category text not null,
  description text not null,
  status text not null default 'open' check (status in ('open','investigating','resolved','closed')),
  created_at timestamptz not null default now()
);

create index rides_passenger_created_idx on public.rides(passenger_user_id, created_at desc);
create index rides_driver_status_idx on public.rides(assigned_driver_profile_id, status);
create index driver_profiles_dispatch_idx on public.driver_profiles(approval_status, availability);
create index vehicles_dispatch_idx on public.vehicles(driver_profile_id, category, approval_status);
create index driver_locations_recorded_idx on public.driver_locations(recorded_at desc);
create index ride_offers_driver_status_idx on public.ride_offers(driver_profile_id, status, expires_at);
create index ride_events_ride_created_idx on public.ride_events(ride_id, created_at);

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.account_role = 'admin'
  );
$$;

revoke all on function private.is_admin() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

alter table public.profiles enable row level security;
alter table public.driver_profiles enable row level security;
alter table public.vehicles enable row level security;
alter table public.service_zones enable row level security;
alter table public.rides enable row level security;
alter table public.driver_locations enable row level security;
alter table public.ride_offers enable row level security;
alter table public.ride_events enable row level security;
alter table public.incident_reports enable row level security;

create policy "profiles_read_own_or_admin" on public.profiles
for select to authenticated
using (id = (select auth.uid()) or (select private.is_admin()));

create policy "driver_profiles_read_own_or_admin" on public.driver_profiles
for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy "vehicles_read_owner_or_admin" on public.vehicles
for select to authenticated
using (
  exists (select 1 from public.driver_profiles dp
          where dp.id = driver_profile_id and dp.user_id = (select auth.uid()))
  or (select private.is_admin())
);

create policy "zones_read_authenticated" on public.service_zones
for select to authenticated
using (is_active or (select private.is_admin()));

create policy "rides_read_participants_or_admin" on public.rides
for select to authenticated
using (
  passenger_user_id = (select auth.uid())
  or exists (select 1 from public.driver_profiles dp
             where dp.id = assigned_driver_profile_id and dp.user_id = (select auth.uid()))
  or (select private.is_admin())
);

create policy "driver_locations_read_self_or_admin" on public.driver_locations
for select to authenticated
using (
  exists (select 1 from public.driver_profiles dp
          where dp.id = driver_profile_id and dp.user_id = (select auth.uid()))
  or (select private.is_admin())
);

create policy "driver_locations_insert_self" on public.driver_locations
for insert to authenticated
with check (
  exists (select 1 from public.driver_profiles dp
          where dp.id = driver_profile_id and dp.user_id = (select auth.uid())
            and dp.approval_status = 'approved')
);

create policy "driver_locations_update_self" on public.driver_locations
for update to authenticated
using (
  exists (select 1 from public.driver_profiles dp
          where dp.id = driver_profile_id and dp.user_id = (select auth.uid())
            and dp.approval_status = 'approved')
)
with check (
  exists (select 1 from public.driver_profiles dp
          where dp.id = driver_profile_id and dp.user_id = (select auth.uid())
            and dp.approval_status = 'approved')
);

create policy "offers_read_driver_or_admin" on public.ride_offers
for select to authenticated
using (
  exists (select 1 from public.driver_profiles dp
          where dp.id = driver_profile_id and dp.user_id = (select auth.uid()))
  or (select private.is_admin())
);

create policy "ride_events_read_participants_or_admin" on public.ride_events
for select to authenticated
using (
  exists (select 1 from public.rides r
          where r.id = ride_id and (
            r.passenger_user_id = (select auth.uid())
            or exists (select 1 from public.driver_profiles dp
                       where dp.id = r.assigned_driver_profile_id and dp.user_id = (select auth.uid()))
          ))
  or (select private.is_admin())
);

create policy "incidents_read_reporter_or_admin" on public.incident_reports
for select to authenticated
using (reporter_user_id = (select auth.uid()) or (select private.is_admin()));

revoke all on public.profiles, public.driver_profiles, public.vehicles, public.service_zones,
  public.rides, public.driver_locations, public.ride_offers, public.ride_events,
  public.incident_reports from anon, authenticated;

grant select on public.profiles, public.driver_profiles, public.vehicles, public.service_zones,
  public.rides, public.ride_offers, public.ride_events, public.incident_reports to authenticated;
grant select, insert, update on public.driver_locations to authenticated;
grant update (availability) on public.driver_profiles to authenticated;

create policy "driver_update_own_availability" on public.driver_profiles
for update to authenticated
using (user_id = (select auth.uid()) and approval_status = 'approved')
with check (user_id = (select auth.uid()) and approval_status = 'approved');

-- Server-only atomic assignment. The Edge Function authenticates the caller first,
-- then invokes this RPC using its server credential.
create or replace function public.accept_ride_offer(p_offer_id uuid, p_driver_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_offer public.ride_offers%rowtype;
  v_ride public.rides%rowtype;
  v_driver_id uuid;
begin
  select dp.id into v_driver_id
  from public.driver_profiles dp
  where dp.user_id = p_driver_user_id
    and dp.approval_status = 'approved'
  for update;

  if v_driver_id is null then
    raise exception 'Driver is not approved';
  end if;

  select * into v_offer from public.ride_offers
  where id = p_offer_id and driver_profile_id = v_driver_id
  for update;

  if not found or v_offer.status <> 'pending' or v_offer.expires_at <= now() then
    raise exception 'Offer is unavailable or expired';
  end if;

  select * into v_ride from public.rides where id = v_offer.ride_id for update;

  if not found or v_ride.status not in ('searching','offered')
     or v_ride.assigned_driver_profile_id is not null then
    raise exception 'Ride has already been assigned or is no longer available';
  end if;

  update public.rides
  set assigned_driver_profile_id = v_driver_id,
      status = 'assigned',
      assigned_at = now(),
      updated_at = now()
  where id = v_ride.id;

  update public.ride_offers
  set status = 'accepted', responded_at = now()
  where id = p_offer_id;

  update public.ride_offers
  set status = 'cancelled', responded_at = now()
  where ride_id = v_ride.id and id <> p_offer_id and status = 'pending';

  update public.driver_profiles set availability = 'on_trip', updated_at = now()
  where id = v_driver_id;

  insert into public.ride_events(ride_id, actor_user_id, event_type, event_data)
  values (v_ride.id, p_driver_user_id, 'driver_assigned',
          jsonb_build_object('driver_profile_id', v_driver_id, 'offer_id', p_offer_id));

  return v_ride.id;
end;
$$;

revoke all on function public.accept_ride_offer(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_ride_offer(uuid, uuid) to service_role;
