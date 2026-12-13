create table if not exists public.driver_push_tokens (
  id uuid primary key default gen_random_uuid(),
  driver_profile_id uuid not null references public.driver_profiles(id) on delete cascade,
  expo_push_token text not null,
  platform text not null check (platform in ('android', 'ios')),
  device_name text,
  is_active boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint driver_push_tokens_token_length check (char_length(expo_push_token) between 20 and 512),
  constraint driver_push_tokens_expo_token_unique unique (expo_push_token)
);

create index if not exists driver_push_tokens_driver_active_idx
  on public.driver_push_tokens (driver_profile_id, is_active);

alter table public.driver_push_tokens enable row level security;

revoke all on table public.driver_push_tokens from public, anon, authenticated;
grant all on table public.driver_push_tokens to service_role;

drop policy if exists driver_push_tokens_service_role_only on public.driver_push_tokens;
create policy driver_push_tokens_service_role_only
  on public.driver_push_tokens
  for all
  to service_role
  using (true)
  with check (true);

comment on table public.driver_push_tokens is
  'Expo push tokens for YOUGO Driver installations. Accessible only to the trusted service_role backend; never expose tokens through the client Data API.';
