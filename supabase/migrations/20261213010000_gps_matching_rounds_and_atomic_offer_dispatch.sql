alter table public.rides
  add column if not exists dispatch_round smallint not null default 0;

alter table public.rides
  add constraint rides_dispatch_round_range
  check (dispatch_round between 0 and 3);

create unique index if not exists ride_offers_one_per_driver_per_ride
  on public.ride_offers (ride_id, driver_profile_id);

create index if not exists ride_offers_dispatch_lookup
  on public.ride_offers (ride_id, status, expires_at);

create or replace function public.dispatch_next_ride_round(p_ride_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_ride public.rides%rowtype;
  v_round smallint;
  v_radius integer;
  v_inserted integer;
  v_pending integer;
begin
  select * into v_ride
  from public.rides
  where id = p_ride_id
  for update;

  if not found then
    return jsonb_build_object('assigned', false, 'reason', 'ride_not_found');
  end if;

  if v_ride.status not in ('searching', 'offered')
     or v_ride.assigned_driver_profile_id is not null then
    return jsonb_build_object('assigned', v_ride.assigned_driver_profile_id is not null,
      'reason', 'ride_not_searchable', 'status', v_ride.status);
  end if;

  update public.ride_offers
  set status = 'expired', responded_at = now()
  where ride_id = p_ride_id
    and status = 'pending'
    and expires_at <= now();

  select count(*) into v_pending
  from public.ride_offers
  where ride_id = p_ride_id
    and status = 'pending'
    and expires_at > now();

  if v_pending > 0 then
    return jsonb_build_object('assigned', false, 'reason', 'offers_pending',
      'pending_count', v_pending, 'dispatch_round', v_ride.dispatch_round);
  end if;

  for v_round in (v_ride.dispatch_round + 1)..3 loop
    v_radius := case v_round when 1 then 2000 when 2 then 4000 else 6000 end;

    with candidates as (
      select dp.id as driver_profile_id,
        6371000 * 2 * asin(sqrt(least(1::double precision,
          power(sin(radians(dl.latitude - v_ride.pickup_lat) / 2), 2)
          + cos(radians(v_ride.pickup_lat)) * cos(radians(dl.latitude))
          * power(sin(radians(dl.longitude - v_ride.pickup_lng) / 2), 2)
        ))) as distance_meters
      from public.driver_profiles dp
      join public.driver_locations dl on dl.driver_profile_id = dp.id
      join public.vehicles v on v.driver_profile_id = dp.id
      where dp.approval_status = 'approved'
        and dp.availability = 'online'
        and v.approval_status = 'approved'
        and v.category = v_ride.vehicle_category
        and dl.recorded_at <= now()
        and dl.recorded_at >= now() - interval '120 seconds'
        and (dl.accuracy_meters is null or dl.accuracy_meters <= 100)
        and not exists (
          select 1 from public.rides active_ride
          where active_ride.assigned_driver_profile_id = dp.id
            and active_ride.status in ('assigned','driver_arriving','arrived','in_progress')
        )
        and not exists (
          select 1 from public.ride_offers previous_offer
          where previous_offer.ride_id = p_ride_id
            and previous_offer.driver_profile_id = dp.id
        )
      group by dp.id, dl.latitude, dl.longitude
    )
    insert into public.ride_offers (ride_id, driver_profile_id, expires_at)
    select p_ride_id, c.driver_profile_id, now() + interval '25 seconds'
    from candidates c
    where c.distance_meters <= v_radius
    order by c.distance_meters
    limit 8
    on conflict (ride_id, driver_profile_id) do nothing;

    get diagnostics v_inserted = row_count;

    if v_inserted > 0 then
      update public.rides
      set status = 'offered', dispatch_round = v_round, updated_at = now()
      where id = p_ride_id;

      insert into public.ride_events (ride_id, event_type, event_data)
      values (p_ride_id, 'dispatch_round_started',
        jsonb_build_object('round', v_round, 'radius_meters', v_radius,
          'offers_sent', v_inserted, 'offer_ttl_seconds', 25));

      return jsonb_build_object('assigned', false, 'reason', 'offers_sent',
        'dispatch_round', v_round, 'radius_meters', v_radius, 'offers_sent', v_inserted);
    end if;

    update public.rides set dispatch_round = v_round, updated_at = now()
    where id = p_ride_id;
  end loop;

  update public.rides
  set status = 'no_driver_found', dispatch_round = 3, updated_at = now()
  where id = p_ride_id;

  insert into public.ride_events (ride_id, event_type, event_data)
  values (p_ride_id, 'no_driver_found',
    jsonb_build_object('reason', 'all_search_radii_exhausted', 'max_radius_meters', 6000));

  return jsonb_build_object('assigned', false, 'reason', 'no_driver_found',
    'dispatch_round', 3, 'max_radius_meters', 6000);
end;
$function$;

revoke all on function public.dispatch_next_ride_round(uuid) from public, anon, authenticated;
grant execute on function public.dispatch_next_ride_round(uuid) to service_role;
