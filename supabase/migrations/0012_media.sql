-- ============================================================================
-- Media: the books, series and movies you want to get through, and how far
-- you are.
--
-- One table for all three. Each item is on your list ('want'), under way
-- ('active': reading or watching), finished ('done') or dropped. Books track
-- the page you are on out of how many, and can carry a category of your own
-- choosing; series track the season and episode.
--
-- Adds one table. Nothing you already have is changed. Safe to run more than
-- once.
-- ============================================================================

create table if not exists public.media_items (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  kind           text not null check (kind in ('book', 'series', 'movie')),
  title          text not null check (length(trim(title)) between 1 and 300),
  -- The author, or for a series or movie whatever helps you find it.
  creator        text,
  -- Your own category, e.g. Business, Faith, Biography. Books mostly.
  category       text check (category is null or length(trim(category)) between 1 and 60),
  status         text not null default 'want' check (status in ('want', 'active', 'done', 'dropped')),
  current_page   integer check (current_page is null or current_page >= 0),
  total_pages    integer check (total_pages is null or total_pages > 0),
  season         integer check (season is null or season >= 1),
  episode        integer check (episode is null or episode >= 0),
  total_seasons  integer check (total_seasons is null or total_seasons >= 1),
  started_on     date,
  finished_on    date,
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists media_items_user_idx on public.media_items (user_id, kind, status, updated_at desc);

do $$
declare
  t text := 'media_items';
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
