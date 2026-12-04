alter table public.platform_allowed_users
  add column can_view_logs boolean not null default false;

create table public.operational_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default clock_timestamp(),
  level text not null check (level in ('info', 'warn', 'error')),
  source text not null check (source in ('bot', 'web_server', 'browser')),
  stage text not null check (stage ~ '^[a-z_]{1,40}$'),
  code text not null check (code ~ '^[A-Z0-9_]{1,64}$'),
  message text not null check (char_length(message) between 1 and 2000),
  play_request_id uuid,
  guild_id text check (guild_id ~ '^[0-9]{1,24}$'),
  video_id text check (video_id ~ '^[a-zA-Z0-9_-]{6,32}$'),
  strategy text check (strategy in ('visionos', 'mweb')),
  http_status integer check (http_status between 100 and 599)
);

create index operational_logs_history_idx on public.operational_logs (created_at desc, id desc);
create index operational_logs_request_idx on public.operational_logs (play_request_id, created_at desc, id desc);

alter table public.operational_logs enable row level security;
revoke all on public.operational_logs from public, anon, authenticated, service_role;
grant select on public.operational_logs to authenticated;
grant insert (level, source, stage, code, message, play_request_id, guild_id, video_id, strategy, http_status)
  on public.operational_logs to service_role;

create policy "Operators can read recent diagnostic logs"
on public.operational_logs
for select to authenticated
using (
  created_at >= statement_timestamp() - interval '168 hours'
  and exists (
    select 1 from public.platform_allowed_users
    where user_id = (select auth.uid()) and can_view_logs
  )
);

-- Configure a password separately. The bot account can only insert diagnostics.
create role rato_log_writer login;
grant usage on schema public to rato_log_writer;
grant insert (level, stage, code, message, play_request_id, guild_id, video_id, strategy, http_status)
  on public.operational_logs to rato_log_writer;
alter table public.operational_logs alter column source set default 'bot';
create policy "Bot can append diagnostic logs"
on public.operational_logs
for insert to rato_log_writer
with check (source = 'bot');

alter publication supabase_realtime add table public.operational_logs;

create extension if not exists pg_cron;
select cron.schedule(
  'purge-operational-logs',
  '* * * * *',
  $$delete from public.operational_logs where created_at < statement_timestamp() - interval '168 hours'$$
);
