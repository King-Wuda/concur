-- ============================================================================
-- Row level security check.
--
-- This app is a single hosted deployment reachable from the open internet, and
-- the only thing standing between one person's receipts and another's is the
-- set of policies in 0001_init.sql. This script proves they hold: it creates
-- two users, gives the first one a month's worth of data, and then checks that
-- the second can neither read it, change it, delete it, nor plant rows under
-- the first user's id.
--
-- Run it against a throwaway Postgres that has the migrations applied (see
-- supabase/tests/README.md). Every assertion raises an exception on failure,
-- so a clean run means every check passed.
-- ============================================================================

begin;

-- Two users. `owner` has the data; `intruder` is signed in but is someone else.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'owner@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'intruder@example.com')
on conflict (id) do nothing;

-- Seed as the table owner, bypassing policies, so the fixture itself is not
-- what is under test.
insert into public.months (id, user_id, month, salary, salary_after_tax)
values (
  '33333333-3333-3333-3333-333333333333',
  '11111111-1111-1111-1111-111111111111',
  '2026-09-01', 50000, 38000
);

insert into public.budgets (user_id, month_id, category, budgeted_amount)
values (
  '11111111-1111-1111-1111-111111111111',
  '33333333-3333-3333-3333-333333333333',
  'Groceries', 4000
);

insert into public.receipts (id, user_id, month_id, store_name, date, total, category)
values (
  '44444444-4444-4444-4444-444444444444',
  '11111111-1111-1111-1111-111111111111',
  '33333333-3333-3333-3333-333333333333',
  'Checkers Hyper', '2026-09-08', 4250, 'Groceries'
);

insert into public.line_items (user_id, receipt_id, item_name, amount, category)
values (
  '11111111-1111-1111-1111-111111111111',
  '44444444-4444-4444-4444-444444444444',
  'Milk 2L', 32.99, 'Groceries'
);

insert into public.fixed_expenses (user_id, month_id, name, amount, category)
values (
  '11111111-1111-1111-1111-111111111111',
  '33333333-3333-3333-3333-333333333333',
  'Spotify', 69, 'Subscriptions'
);

insert into public.income (user_id, month_id, source, date, amount)
values (
  '11111111-1111-1111-1111-111111111111',
  '33333333-3333-3333-3333-333333333333',
  'Mum', '2026-09-05', 1500
);

insert into public.workout_days (id, user_id, code, name)
values (
  '55555555-5555-5555-5555-555555555555',
  '11111111-1111-1111-1111-111111111111',
  'A', 'Workout A'
);

insert into public.workout_exercises (user_id, day_id, name, scheme, sets)
values (
  '11111111-1111-1111-1111-111111111111',
  '55555555-5555-5555-5555-555555555555',
  'Incline bench', 'RPT', 3
);

insert into public.workout_sessions (id, user_id, day_id, day_code, day_name, date)
values (
  '66666666-6666-6666-6666-666666666666',
  '11111111-1111-1111-1111-111111111111',
  '55555555-5555-5555-5555-555555555555',
  'A', 'Workout A', '2026-10-20'
);

insert into public.workout_sets
  (user_id, session_id, exercise_name, scheme, set_number, target, weight_kg, reps)
values (
  '11111111-1111-1111-1111-111111111111',
  '66666666-6666-6666-6666-666666666666',
  'Incline bench', 'RPT', 1, '4-6', 60, 6
);

insert into public.goals (id, user_id, title, deadline)
values (
  '77777777-7777-7777-7777-777777777777',
  '11111111-1111-1111-1111-111111111111',
  'Run a half marathon', '2027-06-01'
);

insert into public.goal_milestones (user_id, goal_id, title)
values (
  '11111111-1111-1111-1111-111111111111',
  '77777777-7777-7777-7777-777777777777',
  'Run 10 km'
);

insert into public.habits (id, user_id, name, weekdays, goal_id)
values (
  '88888888-8888-8888-8888-888888888888',
  '11111111-1111-1111-1111-111111111111',
  'Skincare', array[0, 3]::smallint[],
  '77777777-7777-7777-7777-777777777777'
);

insert into public.habit_checks (user_id, habit_id, date)
values (
  '11111111-1111-1111-1111-111111111111',
  '88888888-8888-8888-8888-888888888888',
  '2026-11-01'
);

insert into public.body_logs (user_id, date, weight_kg, steps)
values ('11111111-1111-1111-1111-111111111111', '2026-11-01', 82.4, 9500);

insert into public.events (id, user_id, name, budget)
values (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  '11111111-1111-1111-1111-111111111111',
  'Cape Town trip', 8000
);

insert into public.event_participants (id, user_id, event_id, name, is_me)
values
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '11111111-1111-1111-1111-111111111111',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'You', true),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', '11111111-1111-1111-1111-111111111111',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Thabo', false);

insert into public.event_budgets (user_id, event_id, category, amount)
values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Food', 2000);

insert into public.budget_categories (user_id, name, event_id)
values ('11111111-1111-1111-1111-111111111111', 'Cape Town trip', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

-- Paid by someone else: on the event only, in no budget month.
insert into public.receipts
  (user_id, month_id, event_id, paid_by, event_category, store_name, date, total, category)
values (
  '11111111-1111-1111-1111-111111111111', null,
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'cccccccc-cccc-cccc-cccc-cccccccccccc',
  'Accommodation', 'Airbnb', '2026-12-20', 3600, 'Cape Town trip'
);

-- Thabo sent you money for the trip.
insert into public.event_transfers
  (user_id, event_id, from_participant, to_participant, amount, date, month_id)
values (
  '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'cccccccc-cccc-cccc-cccc-cccccccccccc', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  1000, '2026-12-18', '33333333-3333-3333-3333-333333333333'
);

insert into public.user_settings (user_id, step_goal)
values ('11111111-1111-1111-1111-111111111111', 10000);

insert into public.quotes (user_id, kind, text)
values ('11111111-1111-1111-1111-111111111111', 'affirmation', 'I keep my promises to myself.');

insert into public.vision_goals (id, user_id, title, difficulty, horizon, importance_me, importance_legacy)
values (
  'dddddddd-dddd-dddd-dddd-dddddddddddd', '11111111-1111-1111-1111-111111111111',
  'Build a business my children can run', 5, 'lifetime', 5, 5
);
update public.goals set vision_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'
  where user_id = '11111111-1111-1111-1111-111111111111';

insert into public.learning_notes (user_id, source_kind, source_title, body)
values ('11111111-1111-1111-1111-111111111111', 'book', 'Meditations', 'You have power over your mind.');

insert into public.style_items (user_id, "group", kind, url, title)
values ('11111111-1111-1111-1111-111111111111', 'hair', 'link', 'https://www.youtube.com/watch?v=abc', 'Low taper fade');
insert into public.style_items (user_id, "group", kind, title, body)
values ('11111111-1111-1111-1111-111111111111', 'cologne', 'note', 'Signature scents', 'Bleu de Chanel for work.');

insert into public.media_items (user_id, kind, title, creator, category, status, current_page, total_pages)
values ('11111111-1111-1111-1111-111111111111', 'book', 'Meditations', 'Marcus Aurelius', 'Philosophy', 'active', 40, 254);

insert into public.rejection_asks (user_id, ask, outcome, asked_on)
values ('11111111-1111-1111-1111-111111111111', 'Asked for a discount at the till', 'no', '2027-01-02');

-- --------------------------------------------------------------------------
-- The owner sees their own rows.
-- --------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

do $$
begin
  if (select count(*) from public.months) <> 1 then
    raise exception 'owner cannot see their own month';
  end if;
  if (select count(*) from public.receipts) <> 2 then
    raise exception 'owner cannot see their own receipt';
  end if;
  if (select count(*) from public.line_items) <> 1 then
    raise exception 'owner cannot see their own line items';
  end if;
  if (select count(*) from public.budgets) <> 1 then
    raise exception 'owner cannot see their own budgets';
  end if;
  if (select count(*) from public.fixed_expenses) <> 1 then
    raise exception 'owner cannot see their own fixed expenses';
  end if;
  if (select count(*) from public.income) <> 1 then
    raise exception 'owner cannot see their own income';
  end if;
  if (select count(*) from public.workout_days) <> 1
     or (select count(*) from public.workout_exercises) <> 1
     or (select count(*) from public.workout_sessions) <> 1
     or (select count(*) from public.workout_sets) <> 1 then
    raise exception 'owner cannot see their own workouts';
  end if;
  if (select count(*) from public.goals) <> 1
     or (select count(*) from public.goal_milestones) <> 1
     or (select count(*) from public.habits) <> 1
     or (select count(*) from public.habit_checks) <> 1
     or (select count(*) from public.body_logs) <> 1
     or (select count(*) from public.quotes) <> 1
     or (select count(*) from public.user_settings) <> 1
     or (select count(*) from public.events) <> 1
     or (select count(*) from public.event_participants) <> 2
     or (select count(*) from public.event_budgets) <> 1
     or (select count(*) from public.budget_categories) <> 1
     or (select count(*) from public.event_transfers) <> 1
     or (select count(*) from public.vision_goals) <> 1
     or (select count(*) from public.learning_notes) <> 1
     or (select count(*) from public.style_items) <> 2
     or (select count(*) from public.media_items) <> 1
     or (select count(*) from public.rejection_asks) <> 1
     or (select count(*) from public.goals where vision_id is not null) <> 1 then
    raise exception 'owner cannot see their own goals, routine or body log';
  end if;
  raise notice 'PASS  owner sees their own rows';
end $$;

-- --------------------------------------------------------------------------
-- A different signed-in user sees none of it.
-- --------------------------------------------------------------------------
set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';

do $$
declare
  t text;
  visible integer;
begin
  foreach t in array array[
    'months', 'budgets', 'receipts', 'line_items', 'fixed_expenses', 'income',
    'workout_days', 'workout_exercises', 'workout_sessions', 'workout_sets',
    'goals', 'goal_milestones', 'habits', 'habit_checks', 'body_logs', 'quotes',
    'user_settings', 'events', 'event_budgets', 'event_participants',
    'budget_categories', 'event_transfers', 'vision_goals', 'learning_notes',
    'style_items', 'media_items', 'rejection_asks'
  ]
  loop
    execute format('select count(*) from public.%I', t) into visible;
    if visible <> 0 then
      raise exception 'another user can read %: % row(s) visible', t, visible;
    end if;
  end loop;
  raise notice 'PASS  another user reads nothing';
end $$;

-- --------------------------------------------------------------------------
-- ...cannot change or delete it either. An UPDATE or DELETE that matches no
-- visible row affects zero rows rather than erroring, so count the effect.
-- --------------------------------------------------------------------------
do $$
declare
  affected integer;
begin
  update public.receipts set total = 1 where id = '44444444-4444-4444-4444-444444444444';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user updated % receipt row(s)', affected;
  end if;

  delete from public.receipts where id = '44444444-4444-4444-4444-444444444444';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user deleted % receipt row(s)', affected;
  end if;

  delete from public.months where id = '33333333-3333-3333-3333-333333333333';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user deleted % month row(s)', affected;
  end if;

  update public.income set amount = 1 where source = 'Mum';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user updated % income row(s)', affected;
  end if;

  update public.workout_sets set reps = 99;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user updated % workout set row(s)', affected;
  end if;

  delete from public.workout_sessions where id = '66666666-6666-6666-6666-666666666666';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user deleted % workout session row(s)', affected;
  end if;

  update public.goals set title = 'Hijacked';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user updated % goal row(s)', affected;
  end if;

  delete from public.habit_checks;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user deleted % habit tick(s)', affected;
  end if;

  update public.body_logs set weight_kg = 1;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user updated % body log row(s)', affected;
  end if;

  update public.vision_goals set title = 'Hijacked';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user updated % vision goal(s)', affected;
  end if;

  update public.media_items set current_page = 1;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user updated % media item(s)', affected;
  end if;

  update public.rejection_asks set outcome = 'yes';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user updated % rejection ask(s)', affected;
  end if;

  delete from public.rejection_asks;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user deleted % rejection ask(s)', affected;
  end if;

  delete from public.style_items;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user deleted % style item(s)', affected;
  end if;

  delete from public.learning_notes;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user deleted % learning note(s)', affected;
  end if;

  update public.user_settings set step_goal = 1;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'another user changed % step goal(s)', affected;
  end if;

  raise notice 'PASS  another user cannot update or delete';
end $$;

-- --------------------------------------------------------------------------
-- ...and cannot write rows attributed to someone else. This is the one that
-- matters most: without the WITH CHECK half of the policy, a client could
-- simply send a different user_id.
-- --------------------------------------------------------------------------
do $$
begin
  begin
    insert into public.receipts (user_id, month_id, store_name, date, total, category)
    values (
      '11111111-1111-1111-1111-111111111111',
      '33333333-3333-3333-3333-333333333333',
      'Planted', '2026-09-09', 1, 'Groceries'
    );
    raise exception 'another user planted a row under the owner''s id';
  exception
    when insufficient_privilege then
      raise notice 'PASS  another user cannot write under someone else''s id';
  end;

  begin
    insert into public.workout_sessions (user_id, day_code, day_name, date)
    values ('11111111-1111-1111-1111-111111111111', 'A', 'Planted', '2026-10-21');
    raise exception 'another user planted a workout under the owner''s id';
  exception
    when insufficient_privilege then
      raise notice 'PASS  another user cannot plant a workout under someone else''s id';
  end;

  begin
    insert into public.habit_checks (user_id, habit_id, date)
    values (
      '11111111-1111-1111-1111-111111111111',
      '88888888-8888-8888-8888-888888888888',
      '2026-11-02'
    );
    raise exception 'another user ticked a habit under the owner''s id';
  exception
    when insufficient_privilege then
      raise notice 'PASS  another user cannot tick someone else''s habit';
  end;

  begin
    insert into public.rejection_asks (user_id, ask)
    values ('11111111-1111-1111-1111-111111111111', 'Planted');
    raise exception 'another user planted an ask under the owner''s id';
  exception
    when insufficient_privilege then
      raise notice 'PASS  another user cannot plant an ask under someone else''s id';
  end;
end $$;

-- --------------------------------------------------------------------------
-- The owner's own writes still work, and are still theirs.
-- --------------------------------------------------------------------------
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

do $$
declare
  affected integer;
begin
  insert into public.receipts (user_id, month_id, store_name, date, total, category)
  values (
    '11111111-1111-1111-1111-111111111111',
    '33333333-3333-3333-3333-333333333333',
    'Pick n Pay', '2026-09-11', 310, 'Groceries'
  );

  update public.receipts set total = 320 where store_name = 'Pick n Pay';
  get diagnostics affected = row_count;
  if affected <> 1 then
    raise exception 'owner could not update their own receipt';
  end if;

  if (select count(*) from public.receipts) <> 3 then
    raise exception 'owner cannot see the receipt they just wrote';
  end if;

  raise notice 'PASS  owner can still read and write their own data';
end $$;

-- --------------------------------------------------------------------------
-- A habit needs real weekdays, and a day can only be ticked once.
-- --------------------------------------------------------------------------
do $$
begin
  begin
    insert into public.habits (user_id, name, weekdays)
    values ('11111111-1111-1111-1111-111111111111', 'Never', array[]::smallint[]);
    raise exception 'a habit with no weekdays was accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.habits (user_id, name, weekdays)
    values ('11111111-1111-1111-1111-111111111111', 'Day eight', array[7]::smallint[]);
    raise exception 'a weekday outside 0-6 was accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.habit_checks (user_id, habit_id, date)
    values (
      '11111111-1111-1111-1111-111111111111',
      '88888888-8888-8888-8888-888888888888',
      '2026-11-01'
    );
    raise exception 'the same habit was ticked twice on one day';
  exception
    when unique_violation then null;
  end;

  begin
    update public.habits set start_time = '21:00', end_time = '20:30'
    where id = '88888888-8888-8888-8888-888888888888';
    raise exception 'a habit ending before it starts was accepted';
  exception
    when check_violation then null;
  end;

  raise notice 'PASS  habit schedules and ticks are validated';

  begin
    insert into public.receipts (user_id, month_id, event_id, store_name, date, total, category)
    values ('11111111-1111-1111-1111-111111111111', null, null, 'Nowhere', '2026-12-01', 5, 'Miscellaneous');
    raise exception 'a receipt in neither a month nor an event was accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.event_participants (user_id, event_id, name, is_me)
    values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Me again', true);
    raise exception 'an event got two of you';
  exception
    when unique_violation then null;
  end;

  raise notice 'PASS  every receipt belongs somewhere, and each event has one of you';

  begin
    insert into public.budget_categories (user_id, name)
    values ('11111111-1111-1111-1111-111111111111', 'Groceries');
    raise exception 'a custom category shadowing a built-in one was accepted';
  exception
    when check_violation then null;
  end;

  -- Your own category works once it exists.
  insert into public.budget_categories (user_id, name)
  values ('11111111-1111-1111-1111-111111111111', 'Gifts');
  insert into public.receipts (user_id, month_id, store_name, date, total, category)
  values (
    '11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333',
    'Gift shop', '2026-09-12', 250, 'Gifts'
  );

  raise notice 'PASS  your own categories are accepted, and cannot shadow built-in ones';
end $$;

-- --------------------------------------------------------------------------
-- The category constraint really is closed.
-- --------------------------------------------------------------------------
do $$
begin
  begin
    insert into public.receipts (user_id, month_id, store_name, date, total, category)
    values (
      '11111111-1111-1111-1111-111111111111',
      '33333333-3333-3333-3333-333333333333',
      'Bad category', '2026-09-12', 10, 'Petrol'
    );
    raise exception 'a category outside the fixed set was accepted';
  exception
    when check_violation then
      raise notice 'PASS  categories outside the fixed set are rejected';
  end;
end $$;

-- --------------------------------------------------------------------------
-- A saved style link must be a web address, never a script.
-- --------------------------------------------------------------------------
do $$
begin
  begin
    insert into public.style_items (user_id, kind, url, title)
    values ('11111111-1111-1111-1111-111111111111', 'link', 'javascript:alert(1)', 'Not a link');
    raise exception 'a javascript: link was accepted';
  exception
    when check_violation then null;
  end;
  begin
    insert into public.style_items (user_id, kind, title)
    values ('11111111-1111-1111-1111-111111111111', 'link', 'A link with no address');
    raise exception 'a link with no address was accepted';
  exception
    when check_violation then null;
  end;
  begin
    insert into public.style_items (user_id, kind, url, title)
    values ('11111111-1111-1111-1111-111111111111', 'note', 'https://example.com', 'A note with an address');
    raise exception 'a note with an address was accepted';
  exception
    when check_violation then
      raise notice 'PASS  style links must be http or https; notes have no address';
  end;
end $$;

reset role;
rollback;
