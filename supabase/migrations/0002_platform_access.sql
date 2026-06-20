create table if not exists public.platform_allowed_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);

alter table public.platform_allowed_users enable row level security;

grant select on table public.platform_allowed_users to authenticated;
grant select, insert, update, delete on table public.platform_allowed_users to service_role;

drop policy if exists "Users can read own platform access" on public.platform_allowed_users;
create policy "Users can read own platform access"
on public.platform_allowed_users
for select to authenticated
using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
