-- Run once in the Supabase SQL editor to enable mobile number + password login for citizens.
alter table public.users add column if not exists password_hash text;

-- (service_role already has access to public.users; nothing else to grant.)
