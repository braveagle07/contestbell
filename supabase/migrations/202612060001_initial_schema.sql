-- ContestBell Run 2 Initial Schema
-- Includes Row Level Security (RLS) on every table AND explicit schema/table GRANTs
-- to `authenticated` (required when automatic API grants are disabled).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Explicitly allow the authenticated role to resolve objects in public
GRANT USAGE ON SCHEMA public TO authenticated;

-- Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. profiles (stores only basic profile + email + user preferences)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  display_name text,
  avatar_url text,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  palette text NOT NULL DEFAULT 'violet' CHECK (palette IN ('violet', 'forest')),
  theme text NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  sound_enabled boolean NOT NULL DEFAULT false,
  default_reminder_offsets text[] NOT NULL DEFAULT ARRAY['24h', '1h', '15m', 'at_start']::text[],
  push_enabled boolean NOT NULL DEFAULT false,
  local_imported_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.profiles FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;

DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "profiles_delete_own" ON public.profiles;
CREATE POLICY "profiles_delete_own"
  ON public.profiles FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = id);

-- Auto-create basic profile row on new auth.users signup (email + name + avatar only)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name'),
    NEW.raw_user_meta_data ->> 'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = COALESCE(EXCLUDED.display_name, public.profiles.display_name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 2. favorites (platforms + contests)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.favorites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('platform', 'contest')),
  target_id text NOT NULL,
  title text,
  platform text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, target_id)
);

CREATE INDEX IF NOT EXISTS idx_favorites_user_kind ON public.favorites (user_id, kind);

ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.favorites FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.favorites TO authenticated;
GRANT ALL ON TABLE public.favorites TO service_role;

DROP POLICY IF EXISTS "favorites_select_own" ON public.favorites;
CREATE POLICY "favorites_select_own"
  ON public.favorites FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "favorites_insert_own" ON public.favorites;
CREATE POLICY "favorites_insert_own"
  ON public.favorites FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "favorites_update_own" ON public.favorites;
CREATE POLICY "favorites_update_own"
  ON public.favorites FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "favorites_delete_own" ON public.favorites;
CREATE POLICY "favorites_delete_own"
  ON public.favorites FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 3. reminders (confirmed contests only; zero duplicate contest rows per user)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contest_id text NOT NULL,
  contest_name text NOT NULL,
  platform text NOT NULL,
  contest_url text,
  start_ms bigint NOT NULL,
  end_ms bigint NOT NULL,
  confidence text NOT NULL DEFAULT 'confirmed' CHECK (confidence = 'confirmed'),
  offsets text[] NOT NULL DEFAULT ARRAY['24h', '1h', '15m', 'at_start']::text[],
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  muted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, contest_id)
);

CREATE INDEX IF NOT EXISTS idx_reminders_user ON public.reminders (user_id);
CREATE INDEX IF NOT EXISTS idx_reminders_active_start ON public.reminders (start_ms) WHERE muted = false;

DROP TRIGGER IF EXISTS trg_reminders_updated_at ON public.reminders;
CREATE TRIGGER trg_reminders_updated_at
  BEFORE UPDATE ON public.reminders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.reminders FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.reminders TO authenticated;
GRANT ALL ON TABLE public.reminders TO service_role;

DROP POLICY IF EXISTS "reminders_select_own" ON public.reminders;
CREATE POLICY "reminders_select_own"
  ON public.reminders FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "reminders_insert_own" ON public.reminders;
CREATE POLICY "reminders_insert_own"
  ON public.reminders FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id AND confidence = 'confirmed');

DROP POLICY IF EXISTS "reminders_update_own" ON public.reminders;
CREATE POLICY "reminders_update_own"
  ON public.reminders FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id AND confidence = 'confirmed');

DROP POLICY IF EXISTS "reminders_delete_own" ON public.reminders;
CREATE POLICY "reminders_delete_own"
  ON public.reminders FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 4. prep_plans
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.prep_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contest_id text NOT NULL,
  title text NOT NULL DEFAULT 'Contest Preparation Plan',
  stage text NOT NULL DEFAULT 'before' CHECK (stage IN ('before', 'during', 'after')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, contest_id)
);

DROP TRIGGER IF EXISTS trg_prep_plans_updated_at ON public.prep_plans;
CREATE TRIGGER trg_prep_plans_updated_at
  BEFORE UPDATE ON public.prep_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.prep_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.prep_plans FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.prep_plans TO authenticated;
GRANT ALL ON TABLE public.prep_plans TO service_role;

DROP POLICY IF EXISTS "prep_plans_select_own" ON public.prep_plans;
CREATE POLICY "prep_plans_select_own"
  ON public.prep_plans FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "prep_plans_insert_own" ON public.prep_plans;
CREATE POLICY "prep_plans_insert_own"
  ON public.prep_plans FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "prep_plans_update_own" ON public.prep_plans;
CREATE POLICY "prep_plans_update_own"
  ON public.prep_plans FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "prep_plans_delete_own" ON public.prep_plans;
CREATE POLICY "prep_plans_delete_own"
  ON public.prep_plans FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 5. prep_tasks
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.prep_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.prep_plans(id) ON DELETE CASCADE,
  title text NOT NULL,
  duration_min integer NOT NULL DEFAULT 15 CHECK (duration_min >= 0 AND duration_min <= 600),
  completed boolean NOT NULL DEFAULT false,
  is_recommended boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prep_tasks_plan ON public.prep_tasks (plan_id, sort_order);

DROP TRIGGER IF EXISTS trg_prep_tasks_updated_at ON public.prep_tasks;
CREATE TRIGGER trg_prep_tasks_updated_at
  BEFORE UPDATE ON public.prep_tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.prep_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.prep_tasks FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.prep_tasks TO authenticated;
GRANT ALL ON TABLE public.prep_tasks TO service_role;

DROP POLICY IF EXISTS "prep_tasks_select_own" ON public.prep_tasks;
CREATE POLICY "prep_tasks_select_own"
  ON public.prep_tasks FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "prep_tasks_insert_own" ON public.prep_tasks;
CREATE POLICY "prep_tasks_insert_own"
  ON public.prep_tasks FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.prep_plans p
      WHERE p.id = plan_id AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "prep_tasks_update_own" ON public.prep_tasks;
CREATE POLICY "prep_tasks_update_own"
  ON public.prep_tasks FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "prep_tasks_delete_own" ON public.prep_tasks;
CREATE POLICY "prep_tasks_delete_own"
  ON public.prep_tasks FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 6. prev_contest_status (practiced / saved)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.prev_contest_status (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  platform text NOT NULL,
  contest_id text NOT NULL,
  contest_name text,
  practiced boolean NOT NULL DEFAULT false,
  saved_for_later boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, contest_id)
);

DROP TRIGGER IF EXISTS trg_prev_contest_status_updated_at ON public.prev_contest_status;
CREATE TRIGGER trg_prev_contest_status_updated_at
  BEFORE UPDATE ON public.prev_contest_status
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.prev_contest_status ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.prev_contest_status FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.prev_contest_status TO authenticated;
GRANT ALL ON TABLE public.prev_contest_status TO service_role;

DROP POLICY IF EXISTS "prev_contest_status_select_own" ON public.prev_contest_status;
CREATE POLICY "prev_contest_status_select_own"
  ON public.prev_contest_status FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "prev_contest_status_insert_own" ON public.prev_contest_status;
CREATE POLICY "prev_contest_status_insert_own"
  ON public.prev_contest_status FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "prev_contest_status_update_own" ON public.prev_contest_status;
CREATE POLICY "prev_contest_status_update_own"
  ON public.prev_contest_status FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "prev_contest_status_delete_own" ON public.prev_contest_status;
CREATE POLICY "prev_contest_status_delete_own"
  ON public.prev_contest_status FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 7. contest_reviews (manual entry only; never fabricated)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.contest_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contest_id text NOT NULL,
  contest_name text NOT NULL,
  platform text NOT NULL,
  solved_count integer NOT NULL DEFAULT 0 CHECK (solved_count >= 0),
  attempted_count integer NOT NULL DEFAULT 0 CHECK (attempted_count >= 0),
  unsolved_count integer NOT NULL DEFAULT 0 CHECK (unsolved_count >= 0),
  mistake_journal text,
  upsolving_list jsonb NOT NULL DEFAULT '[]'::jsonb,
  topics_to_revise text[] NOT NULL DEFAULT ARRAY[]::text[],
  next_suggestions text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, contest_id)
);

DROP TRIGGER IF EXISTS trg_contest_reviews_updated_at ON public.contest_reviews;
CREATE TRIGGER trg_contest_reviews_updated_at
  BEFORE UPDATE ON public.contest_reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.contest_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.contest_reviews FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contest_reviews TO authenticated;
GRANT ALL ON TABLE public.contest_reviews TO service_role;

DROP POLICY IF EXISTS "contest_reviews_select_own" ON public.contest_reviews;
CREATE POLICY "contest_reviews_select_own"
  ON public.contest_reviews FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "contest_reviews_insert_own" ON public.contest_reviews;
CREATE POLICY "contest_reviews_insert_own"
  ON public.contest_reviews FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "contest_reviews_update_own" ON public.contest_reviews;
CREATE POLICY "contest_reviews_update_own"
  ON public.contest_reviews FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "contest_reviews_delete_own" ON public.contest_reviews;
CREATE POLICY "contest_reviews_delete_own"
  ON public.contest_reviews FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 8. notes
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contest_id text NOT NULL,
  stage text NOT NULL DEFAULT 'during' CHECK (stage IN ('before', 'during', 'after')),
  content text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, contest_id, stage)
);

DROP TRIGGER IF EXISTS trg_notes_updated_at ON public.notes;
CREATE TRIGGER trg_notes_updated_at
  BEFORE UPDATE ON public.notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.notes FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.notes TO authenticated;
GRANT ALL ON TABLE public.notes TO service_role;

DROP POLICY IF EXISTS "notes_select_own" ON public.notes;
CREATE POLICY "notes_select_own"
  ON public.notes FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "notes_insert_own" ON public.notes;
CREATE POLICY "notes_insert_own"
  ON public.notes FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "notes_update_own" ON public.notes;
CREATE POLICY "notes_update_own"
  ON public.notes FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "notes_delete_own" ON public.notes;
CREATE POLICY "notes_delete_own"
  ON public.notes FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 9. push_subscriptions
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  is_ios_standalone boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  UNIQUE (user_id, endpoint)
);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.push_subscriptions FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;

DROP POLICY IF EXISTS "push_subscriptions_select_own" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_select_own"
  ON public.push_subscriptions FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "push_subscriptions_insert_own" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_insert_own"
  ON public.push_subscriptions FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "push_subscriptions_update_own" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_update_own"
  ON public.push_subscriptions FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "push_subscriptions_delete_own" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_delete_own"
  ON public.push_subscriptions FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 10. notification_log (delivery audit log; unique constraint prevents duplicates)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notification_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contest_id text NOT NULL,
  contest_name text,
  platform text,
  offset_key text NOT NULL CHECK (offset_key IN ('24h', '1h', '15m', 'at_start')),
  channel text NOT NULL CHECK (channel IN ('web_push', 'browser_notification', 'in_app')),
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'failed', 'skipped')),
  scheduled_for timestamptz,
  delivered_at timestamptz NOT NULL DEFAULT now(),
  error_message text,
  UNIQUE (user_id, contest_id, offset_key, channel)
);

CREATE INDEX IF NOT EXISTS idx_notification_log_user_time
  ON public.notification_log (user_id, delivered_at DESC);

ALTER TABLE public.notification_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.notification_log FROM anon, public;
GRANT SELECT, INSERT, DELETE ON TABLE public.notification_log TO authenticated;
GRANT ALL ON TABLE public.notification_log TO service_role;

DROP POLICY IF EXISTS "notification_log_select_own" ON public.notification_log;
CREATE POLICY "notification_log_select_own"
  ON public.notification_log FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "notification_log_insert_own" ON public.notification_log;
CREATE POLICY "notification_log_insert_own"
  ON public.notification_log FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "notification_log_delete_own" ON public.notification_log;
CREATE POLICY "notification_log_delete_own"
  ON public.notification_log FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);
