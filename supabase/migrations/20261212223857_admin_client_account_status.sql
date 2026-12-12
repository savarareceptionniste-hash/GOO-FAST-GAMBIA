create or replace function public.admin_list_client_account_status()
returns table (user_id uuid, account_status text, banned_until timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not (select private.is_admin()) then
    raise exception 'Administrator role required' using errcode = '42501';
  end if;
  return query
    select u.id,
      case when u.banned_until is not null and u.banned_until > now() then 'suspended' else 'active' end,
      u.banned_until
    from auth.users u
    join public.profiles p on p.id = u.id
    where p.account_role = 'passenger'
    order by u.created_at desc
    limit 500;
end;
$function$;

revoke all on function public.admin_list_client_account_status() from public;
revoke all on function public.admin_list_client_account_status() from anon;
grant execute on function public.admin_list_client_account_status() to authenticated;
