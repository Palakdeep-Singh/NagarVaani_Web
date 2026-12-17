-- Run once in the Supabase SQL editor to make dashboard chat permanent.
-- Until it exists, the server keeps messages in memory (lost on restart).
create table if not exists public.dashboard_messages (
  id           uuid primary key default gen_random_uuid(),
  sender_name  text not null,
  sender_role  text not null,
  receiver_role text not null,
  content      text not null,
  created_at   timestamptz not null default now()
);
create index if not exists dashboard_messages_created_idx on public.dashboard_messages (created_at desc);
alter table public.dashboard_messages enable row level security;  -- server uses the service key; no public policies

-- Newer Supabase projects do not auto-grant table access: let the server (service_role) use it.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.dashboard_messages to service_role;
