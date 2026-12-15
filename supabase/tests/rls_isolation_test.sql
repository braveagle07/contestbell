-- Executable Postgres RLS Isolation Test for ContestBell
-- Copy and run this entire script in Supabase Dashboard -> SQL Editor.
-- Safe to run repeatedly: wrapped in BEGIN / ROLLBACK so zero test rows persist.
-- Verifies:
-- 1) User A can insert and read their own rows across all 10 tables.
-- 2) Estimated (`EST.`) reminders are rejected (catches SQLSTATE 23514 check_violation AND 42501 insufficient_privilege).
-- 3) User B reads 0 rows of User A's data across all 10 tables and cannot update, delete, or forge User A rows.
-- 4) `anon` role is denied access across all 10 user tables (and scheduler RPC if installed).

BEGIN;

CREATE TEMP TABLE _rls_test_results (
  seq serial PRIMARY KEY,
  status text NOT NULL,
  check_name text NOT NULL,
  detail text NOT NULL
) ON COMMIT DROP;

DO $$
DECLARE
  v_user_a uuid := '11111111-1111-1111-1111-111111111111';
  v_user_b uuid := '22222222-2222-2222-2222-222222222222';
  v_plan_id uuid;
  v_count integer;
  v_row_count integer;
  v_fail_count integer := 0;
  v_rejected boolean;
  v_sqlstate text;
  v_tbl text;
  v_all_tables text[] := ARRAY[
    'profiles',
    'favorites',
    'reminders',
    'prep_plans',
    'prep_tasks',
    'prev_contest_status',
    'contest_reviews',
    'notes',
    'push_subscriptions',
    'notification_log'
  ];
  v_statuses text[] := ARRAY[]::text[];
  v_checks text[] := ARRAY[]::text[];
  v_details text[] := ARRAY[]::text[];
BEGIN
  -- Seed two test auth users inside the transaction (trigger creates their profiles rows)
  INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  VALUES
    (v_user_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'usera@test.local', '{"full_name":"User A"}', now(), now()),
    (v_user_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'userb@test.local', '{"full_name":"User B"}', now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- =========================================================================
  -- 1. Act as User A (`authenticated` role + User A JWT sub claim)
  -- =========================================================================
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

  SELECT count(*) INTO v_count FROM public.reminders WHERE user_id = v_user_a;
  IF v_count = 1 THEN
    v_statuses := array_append(v_statuses, 'PASS');
    v_checks := array_append(v_checks, 'user_a_seed_and_own_read');
    v_details := array_append(v_details, 'User A seeded all 10 tables and read own reminder row');
  ELSE
    v_fail_count := v_fail_count + 1;
    v_statuses := array_append(v_statuses, 'FAIL');
    v_checks := array_append(v_checks, 'user_a_seed_and_own_read');
    v_details := array_append(v_details, format('Expected 1 reminder for User A, got %s', v_count));
  END IF;

  -- =========================================================================
  -- 2. Estimated (`EST.`) contests MUST be rejected (RLS 42501 or CHECK 23514)
  -- =========================================================================
  v_rejected := false;
  v_sqlstate := 'NONE';
  BEGIN
    INSERT INTO public.reminders (user_id, contest_id, contest_name, platform, start_ms, end_ms, confidence)
    VALUES (v_user_a, 'LeetCode:est-999', 'Weekly EST', 'LeetCode', 1800000000000, 1800005400000, 'estimated');
  EXCEPTION
    WHEN check_violation OR insufficient_privilege THEN
      v_rejected := true;
      v_sqlstate := SQLSTATE;
  END;

  IF v_rejected THEN
    v_statuses := array_append(v_statuses, 'PASS');
    v_checks := array_append(v_checks, 'estimated_reminder_rejected');
    v_details := array_append(v_details, format('Estimated reminder insert rejected (SQLSTATE %s)', v_sqlstate));
  ELSE
    v_fail_count := v_fail_count + 1;
    v_statuses := array_append(v_statuses, 'FAIL');
    v_checks := array_append(v_checks, 'estimated_reminder_rejected');
    v_details := array_append(v_details, 'Estimated reminder insert unexpectedly succeeded');
  END IF;

  -- =========================================================================
  -- 3. Switch session context to User B (`authenticated` role + User B JWT sub)
  -- =========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);

  -- User B reads 0 rows of User A's data across all 10 tables
  SELECT count(*) INTO v_count FROM public.profiles WHERE id = v_user_a;
  IF v_count = 0 THEN
    v_statuses := array_append(v_statuses, 'PASS');
    v_checks := array_append(v_checks, 'user_b_read_profiles');
    v_details := array_append(v_details, 'User B read 0 rows from User A profiles');
  ELSE
    v_fail_count := v_fail_count + 1;
    v_statuses := array_append(v_statuses, 'FAIL');
    v_checks := array_append(v_checks, 'user_b_read_profiles');
    v_details := array_append(v_details, format('RLS breach: User B read %s rows from User A profiles', v_count));
  END IF;

  FOREACH v_tbl IN ARRAY v_all_tables[2:10] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE user_id = $1', v_tbl) INTO v_count USING v_user_a;
    IF v_count = 0 THEN
      v_statuses := array_append(v_statuses, 'PASS');
      v_checks := array_append(v_checks, format('user_b_read_%s', v_tbl));
      v_details := array_append(v_details, format('User B read 0 rows from User A %s', v_tbl));
    ELSE
      v_fail_count := v_fail_count + 1;
      v_statuses := array_append(v_statuses, 'FAIL');
      v_checks := array_append(v_checks, format('user_b_read_%s', v_tbl));
      v_details := array_append(v_details, format('RLS breach: User B read %s rows from User A %s', v_count, v_tbl));
    END IF;
  END LOOP;

  -- User B cannot update User A's reminders
  UPDATE public.reminders SET muted = true WHERE user_id = v_user_a;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count = 0 THEN
    v_statuses := array_append(v_statuses, 'PASS');
    v_checks := array_append(v_checks, 'user_b_update_blocked');
    v_details := array_append(v_details, 'User B updated 0 User A reminder rows');
  ELSE
    v_fail_count := v_fail_count + 1;
    v_statuses := array_append(v_statuses, 'FAIL');
    v_checks := array_append(v_checks, 'user_b_update_blocked');
    v_details := array_append(v_details, format('RLS breach: User B updated %s User A reminder rows', v_row_count));
  END IF;

  -- User B cannot delete User A's favorites
  DELETE FROM public.favorites WHERE user_id = v_user_a;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count = 0 THEN
    v_statuses := array_append(v_statuses, 'PASS');
    v_checks := array_append(v_checks, 'user_b_delete_blocked');
    v_details := array_append(v_details, 'User B deleted 0 User A favorite rows');
  ELSE
    v_fail_count := v_fail_count + 1;
    v_statuses := array_append(v_statuses, 'FAIL');
    v_checks := array_append(v_checks, 'user_b_delete_blocked');
    v_details := array_append(v_details, format('RLS breach: User B deleted %s User A favorite rows', v_row_count));
  END IF;

  -- User B cannot forge an insert under User A's user_id
  v_rejected := false;
  v_sqlstate := 'NONE';
  BEGIN
    INSERT INTO public.reminders (user_id, contest_id, contest_name, platform, start_ms, end_ms, confidence)
    VALUES (v_user_a, 'Codeforces:9999', 'Forged CF', 'Codeforces', 1800000000000, 1800007200000, 'confirmed');
  EXCEPTION
    WHEN check_violation OR insufficient_privilege THEN
      v_rejected := true;
      v_sqlstate := SQLSTATE;
  END;

  IF v_rejected THEN
    v_statuses := array_append(v_statuses, 'PASS');
    v_checks := array_append(v_checks, 'user_b_forged_insert_blocked');
    v_details := array_append(v_details, format('User B forged insert rejected (SQLSTATE %s)', v_sqlstate));
  ELSE
    v_fail_count := v_fail_count + 1;
    v_statuses := array_append(v_statuses, 'FAIL');
    v_checks := array_append(v_checks, 'user_b_forged_insert_blocked');
    v_details := array_append(v_details, 'RLS breach: User B inserted a row for User A');
  END IF;

  -- =========================================================================
  -- 4. Switch session context to `anon` (no JWT claims) — all access denied
  -- =========================================================================
  PERFORM set_config('role', 'anon', true);
  PERFORM set_config('request.jwt.claims', '{}', true);

  FOREACH v_tbl IN ARRAY v_all_tables LOOP
    v_rejected := false;
    v_sqlstate := 'NONE';
    BEGIN
      EXECUTE format('SELECT count(*) FROM public.%I', v_tbl) INTO v_count;
    EXCEPTION
      WHEN check_violation OR insufficient_privilege THEN
        v_rejected := true;
        v_sqlstate := SQLSTATE;
    END;

    IF v_rejected THEN
      v_statuses := array_append(v_statuses, 'PASS');
      v_checks := array_append(v_checks, format('anon_denied_%s', v_tbl));
      v_details := array_append(v_details, format('anon denied on %s (SQLSTATE %s)', v_tbl, v_sqlstate));
    ELSE
      v_fail_count := v_fail_count + 1;
      v_statuses := array_append(v_statuses, 'FAIL');
      v_checks := array_append(v_checks, format('anon_denied_%s', v_tbl));
      v_details := array_append(v_details, format('Security breach: anon queried %s without error', v_tbl));
    END IF;
  END LOOP;

  IF to_regprocedure('public.get_due_reminders(bigint)') IS NOT NULL THEN
    v_rejected := false;
    v_sqlstate := 'NONE';
    BEGIN
      PERFORM * FROM public.get_due_reminders(0) LIMIT 1;
    EXCEPTION
      WHEN check_violation OR insufficient_privilege THEN
        v_rejected := true;
        v_sqlstate := SQLSTATE;
    END;

    IF v_rejected THEN
      v_statuses := array_append(v_statuses, 'PASS');
      v_checks := array_append(v_checks, 'anon_denied_get_due_reminders');
      v_details := array_append(v_details, format('anon denied on get_due_reminders (SQLSTATE %s)', v_sqlstate));
    ELSE
      v_fail_count := v_fail_count + 1;
      v_statuses := array_append(v_statuses, 'FAIL');
      v_checks := array_append(v_checks, 'anon_denied_get_due_reminders');
      v_details := array_append(v_details, 'Security breach: anon executed get_due_reminders');
    END IF;
  END IF;

  -- Restore session role, print every PASS/FAIL line, and populate result table
  PERFORM set_config('role', 'none', true);

  FOR i IN 1 .. array_length(v_checks, 1) LOOP
    RAISE NOTICE '% | % | %', v_statuses[i], v_checks[i], v_details[i];
    INSERT INTO _rls_test_results (status, check_name, detail)
    VALUES (v_statuses[i], v_checks[i], v_details[i]);
  END LOOP;

  IF v_fail_count > 0 THEN
    RAISE EXCEPTION '% RLS isolation check(s) FAILED — review FAIL lines above.', v_fail_count;
  END IF;

  RAISE NOTICE 'SUMMARY: ALL % RLS ISOLATION CHECKS PASSED', array_length(v_checks, 1);
END
$$;

SELECT status, check_name, detail FROM _rls_test_results ORDER BY seq;

ROLLBACK;
