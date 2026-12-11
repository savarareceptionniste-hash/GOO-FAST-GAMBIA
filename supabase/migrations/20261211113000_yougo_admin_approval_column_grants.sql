-- Grant only the columns needed by the invoker approval RPC.
grant update (approval_status, availability, updated_at) on public.driver_profiles to authenticated;
grant update (approval_status, updated_at) on public.vehicles to authenticated;
