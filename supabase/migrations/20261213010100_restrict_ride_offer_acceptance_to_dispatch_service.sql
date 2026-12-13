revoke all on function public.accept_ride_offer(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_ride_offer(uuid, uuid) to service_role;
