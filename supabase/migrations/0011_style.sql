-- ============================================================================
-- Style: what you are building your look from, grouped into outfits,
-- colours, hair, skincare and cologne. Each item is either
--   - a link to a video or post, stored with its title and a thumbnail where
--     the site offers one (nothing is played or copied into the app), or
--   - a note: typed, scanned from photos of handwritten notes, or simply with
--     photos attached. Photos live in the private notes bucket from 0010.
--
-- Adds one table. Nothing you already have is changed. Safe to run more than
-- once.
-- ============================================================================

create table if not exists public.style_items (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  "group"        text not null default 'outfits'
                   check ("group" in ('outfits', 'colours', 'hair', 'skincare', 'cologne')),
  kind           text not null default 'link' check (kind in ('link', 'note')),
  -- A link has an address; a note has none.
  url            text check (url is null or (url ~* '^https?://' and length(url) <= 2000)),
  title          text not null check (length(trim(title)) between 1 and 300),
  author         text,
  thumbnail_url  text check (thumbnail_url is null or thumbnail_url ~* '^https://'),
  -- A link's note, or a note's text.
  body           text,
  image_paths    text[] not null default '{}',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check ((kind = 'link') = (url is not null))
);

create index if not exists style_items_user_idx on public.style_items (user_id, "group", created_at desc);

do $$
declare
  t text := 'style_items';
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
