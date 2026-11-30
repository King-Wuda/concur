-- ============================================================================
-- Who I Am: your lifetime vision, and what you have learnt along the way.
--
-- Vision goals are the big, lifelong ones. Each is rated on four things -
-- how hard it is, how long it will take, how much it matters to you, and how
-- much it matters to your legacy - and can be served by any of your current
-- goals in Goals, which gain an optional link back to one.
--
-- Learning notes are what you took away from a book, series, anime, movie or
-- biography: typed, or photographed and transcribed. Photos are kept in their
-- own private storage bucket, under your user id, like receipts.
--
-- Adds two tables, one optional column on goals and a storage bucket. Nothing
-- you already have is changed. Safe to run more than once.
-- ============================================================================

create table if not exists public.vision_goals (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  title              text not null check (length(trim(title)) between 1 and 200),
  why                text,
  difficulty         smallint not null default 3 check (difficulty between 1 and 5),
  horizon            text not null default '5_10y'
                       check (horizon in ('within_1y', '1_3y', '3_5y', '5_10y', '10y_plus', 'lifetime')),
  importance_me      smallint not null default 3 check (importance_me between 1 and 5),
  importance_legacy  smallint not null default 3 check (importance_legacy between 1 and 5),
  achieved_at        timestamptz,
  position           integer not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists vision_goals_user_idx on public.vision_goals (user_id, position);

-- A current goal can serve one lifetime goal.
alter table public.goals add column if not exists vision_id uuid
  references public.vision_goals (id) on delete set null;
create index if not exists goals_vision_idx on public.goals (vision_id) where vision_id is not null;

create table if not exists public.learning_notes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  source_kind   text not null default 'book'
                  check (source_kind in ('book', 'series', 'anime', 'movie', 'biography', 'other')),
  source_title  text not null check (length(trim(source_title)) between 1 and 200),
  title         text,
  body          text not null default '',
  image_paths   text[] not null default '{}',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists learning_notes_user_idx on public.learning_notes (user_id, created_at desc);

do $$
declare
  t text;
begin
  foreach t in array array['vision_goals', 'learning_notes']
  loop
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
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- Photos of notes: private, stored as <user_id>/<uuid>.<ext>.
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'notes',
  'notes',
  false,
  20971520, -- 20 MB
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists notes_objects_owner_select on storage.objects;
drop policy if exists notes_objects_owner_insert on storage.objects;
drop policy if exists notes_objects_owner_update on storage.objects;
drop policy if exists notes_objects_owner_delete on storage.objects;

create policy notes_objects_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'notes' and (storage.foldername(name))[1] = auth.uid()::text);

create policy notes_objects_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'notes' and (storage.foldername(name))[1] = auth.uid()::text);

create policy notes_objects_owner_update on storage.objects
  for update to authenticated
  using (bucket_id = 'notes' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'notes' and (storage.foldername(name))[1] = auth.uid()::text);

create policy notes_objects_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'notes' and (storage.foldername(name))[1] = auth.uid()::text);
