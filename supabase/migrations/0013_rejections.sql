-- ============================================================================
-- The 1000 rejections challenge: every bold ask you make, and whether it got
-- a yes or a no.
--
-- One row per ask. The answer is empty while you wait to hear back, then
-- 'yes' or 'no'. Both count towards the 1000: the point is to ask.
--
-- Adds one table. Nothing you already have is changed. Safe to run more than
-- once.
-- ============================================================================

create table if not exists public.rejection_asks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  ask         text not null check (length(trim(ask)) between 1 and 300),
  -- Empty until you hear back.
  outcome     text check (outcome is null or outcome in ('yes', 'no')),
  asked_on    date not null default ((now() at time zone 'Africa/Johannesburg')::date),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists rejection_asks_user_idx
  on public.rejection_asks (user_id, asked_on desc, created_at desc);

do $$
declare
  t text := 'rejection_asks';
begin
  execute format('drop trigger if exists %1$s_touch_updated_at on public.%1$s', t);
  execute format(
    'create trigger %1$s_touch_updated_at before update on public.%1$s
       for each row execute function public.touch_updated_at()', t);

  execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  execute format('alter table public.%I enable row level security', t);

  execute format('drop policy if exists %1$s_owner_select on public.%1$s', t);
  execute format('drop policy if exists %1$s_owner_insert on public.%1$s', t);
  execute format('drop policy if exists %1$s_owner_update on public.%1$s', t);
  execute format('drop policy if exists %1$s_owner_delete on public.%1$s', t);

  execute format(
    'create policy %1$s_owner_select on public.%1$s for select using (auth.uid() = user_id)', t);
  execute format(
    'create policy %1$s_owner_insert on public.%1$s for insert with check (auth.uid() = user_id)', t);
  execute format(
    'create policy %1$s_owner_update on public.%1$s for update
       using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
  execute format(
    'create policy %1$s_owner_delete on public.%1$s for delete using (auth.uid() = user_id)', t);
end $$;
