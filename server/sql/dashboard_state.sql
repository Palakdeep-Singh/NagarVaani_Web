-- Optional: makes shared dashboard data (projects, e-files) survive server restarts.
-- Without it the server keeps them in memory (still live between dashboards, lost on restart).
create table if not exists public.dashboard_state (
  key         text primary key,
  value       jsonb not null,
  updated_by  text,
  updated_at  timestamptz not null default now()
);
alter table public.dashboard_state enable row level security;
grant usage on schema public to service_role;
grant select, insert, update, delete on public.dashboard_state to service_role;
