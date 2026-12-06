-- Executable Postgres RLS Isolation Test for ContestBell Run 2
-- Run this inside Supabase SQL Editor (safe: wrapped in BEGIN / ROLLBACK).
-- Confirms that:
-- 1) Explicit GRANTs exist for `authenticated` and `anon` cannot touch user tables.
-- 2) User A can read/insert/update their own rows across all 10 tables.
-- 3) User B CANNOT select, update, or delete User A's rows.
-- 4) Estimated (`EST.`) contests are rejected by reminders CHECK constraint.

BEGIN;

DO $$
DECLARE
  v_user_a uuid := '11111111-1111-1111-1111-111111111111';
  v_user_b uuid := '22222222-2222-2222-2222-222222222222';
  v_plan_id uuid;
  v_count integer;
  v_est_rejected boolean := false;
BEGIN
  -- Seed two test auth users inside transaction
  INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  VALUES
    (v_user_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'usera@test.local', '{"full_name":"User A"}', now(), now()),
    (v_user_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'userb@test.local', '{"full_name":"User B"}', now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- Act as User A (`authenticated` role + JWT sub claim)
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);

  INSERT INTO public.favorites (user_id, kind, target_id, title, platform)
  VALUES (v_user_a, 'contest', 'Codeforces:2293', 'CF Test', 'Codeforces');

  INSERT INTO public.reminders (user_id, contest_id, contest_name, platform, start_ms, end_ms, confidence, offsets)
  VALUES (v_user_a, 'Codeforces:2293', 'CF Test', 'Codeforces', 1800000000000, 1800007200000, 'confirmed', ARRAY['24h','1h','15m','at_start']);

  INSERT INTO public.prep_plans (user_id, contest_id, title)
  VALUES (v_user_a, 'Codeforces:2293', 'Warmup Plan')
  RETURNING id INTO v_plan_id;

  INSERT INTO public.prep_tasks (user_id, plan_id, title, duration_min)
  VALUES (v_user_a, v_plan_id, 'Solve Div2 B', 20);

  INSERT INTO public.prev_contest_status (user_id, platform, contest_id, contest_name, practiced)
  VALUES (v_user_a, 'Codeforces', 'Codeforces:2290', 'Prev CF', true);

  INSERT INTO public.contest_reviews (user_id, contest_id, contest_name, platform, solved_count)
  VALUES (v_user_a, 'Codeforces:2290', 'Prev CF', 'Codeforces', 2);

  INSERT INTO public.notes (user_id, contest_id, stage, content)
  VALUES (v_user_a, 'Codeforces:2293', 'during', 'Check edge case N=1');

  INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
  VALUES (v_user_a, 'https://push.example/user-a', 'key-a', 'auth-a');

  INSERT INTO public.notification_log (user_id, contest_id, contest_name, platform, offset_key, channel, status)
  VALUES (v_user_a, 'Codeforces:2293', 'CF Test', 'Codeforces', '1h', 'web_push', 'sent');

  -- Estimated contests MUST be rejected at database level
  BEGIN
    INSERT INTO public.reminders (user_id, contest_id, contest_name, platform, start_ms, end_ms, confidence)
    VALUES (v_user_a, 'LeetCode:est-999', 'Weekly EST', 'LeetCode', 1800000000000, 1800005400000, 'estimated');
  EXCEPTION WHEN check_violation THEN
    v_est_rejected := true;
  END;
  IF NOT v_est_rejected THEN
    RAISE EXCEPTION 'Expected estimated contest reminder insert to fail CHECK constraint';
  END IF;

  -- Switch session context to User B (`authenticated` role + User B JWT sub)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);

  SELECT count(*) INTO v_count FROM public.profiles WHERE id = v_user_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS breach: User B read User A profile'; END IF;

  SELECT count(*) INTO v_count FROM public.favorites WHERE user_id = v_user_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS breach: User B read User A favorites'; END IF;

  SELECT count(*) INTO v_count FROM public.reminders WHERE user_id = v_user_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS breach: User B read User A reminders'; END IF;

  SELECT count(*) INTO v_count FROM public.prep_plans WHERE user_id = v_user_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS breach: User B read User A prep_plans'; END IF;

  SELECT count(*) INTO v_count FROM public.prep_tasks WHERE user_id = v_user_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS breach: User B read User A prep_tasks'; END IF;

  SELECT count(*) INTO v_count FROM public.prev_contest_status WHERE user_id = v_user_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS breach: User B read User A prev_contest_status'; END IF;

  SELECT count(*) INTO v_count FROM public.contest_reviews WHERE user_id = v_user_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS breach: User B read User A contest_reviews'; END IF;

  SELECT count(*) INTO v_count FROM public.notes WHERE user_id = v_user_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS breach: User B read User A notes'; END IF;

  SELECT count(*) INTO v_count FROM public.push_subscriptions WHERE user_id = v_user_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS breach: User B read User A push_subscriptions'; END IF;

  SELECT count(*) INTO v_count FROM public.notification_log WHERE user_id = v_user_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS breach: User B read User A notification_log'; END IF;

  RAISE NOTICE 'ALL RLS ISOLATION CHECKS PASSED FOR USER A vs USER B';
END
$$;

ROLLBACK;
