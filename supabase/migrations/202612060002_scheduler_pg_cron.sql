-- ContestBell Run 2 Scheduler Helper & Optional pg_cron Setup
-- Preferred scheduler: Supabase pg_cron + pg_net calling the Next.js or Edge dispatcher every minute.
-- Safe to execute even before Vault secrets are configured: the DO block checks whether
-- pg_cron, pg_net, and Vault secrets ('contestbell_dispatch_url', 'contestbell_cron_secret') exist.

CREATE TABLE IF NOT EXISTS public.reminder_dispatch_cursor (
  id integer PRIMARY KEY CHECK (id = 1),
  last_run_at timestamptz,
  last_status text,
  last_dispatched_count integer NOT NULL DEFAULT 0
);

ALTER TABLE public.reminder_dispatch_cursor ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.reminder_dispatch_cursor FROM anon, authenticated, public;
GRANT ALL ON TABLE public.reminder_dispatch_cursor TO service_role;

-- Helper view/function for finding due confirmed reminder offsets in a +/- 90s UTC window
CREATE OR REPLACE FUNCTION public.get_due_reminders(p_now_ms bigint DEFAULT (EXTRACT(EPOCH FROM now()) * 1000)::bigint)
RETURNS TABLE (
  reminder_id uuid,
  user_id uuid,
  contest_id text,
  contest_name text,
  platform text,
  contest_url text,
  start_ms bigint,
  offset_key text,
  timezone text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH offset_defs (key_name, lead_ms) AS (
    VALUES
      ('24h'::text, 86400000::bigint),
      ('1h'::text,  3600000::bigint),
      ('15m'::text,  900000::bigint),
      ('at_start'::text, 0::bigint)
  )
  SELECT
    r.id AS reminder_id,
    r.user_id,
    r.contest_id,
    r.contest_name,
    r.platform,
    r.contest_url,
    r.start_ms,
    o.key_name AS offset_key,
    r.timezone
  FROM public.reminders r
  CROSS JOIN offset_defs o
  WHERE r.muted = false
    AND r.confidence = 'confirmed'
    AND o.key_name = ANY(r.offsets)
    -- Due inside [now - 90s, now + 60s] so 1-minute cron ticks never miss or double-fire
    AND (r.start_ms - o.lead_ms) BETWEEN (p_now_ms - 90000) AND (p_now_ms + 60000)
    AND NOT EXISTS (
      SELECT 1
      FROM public.notification_log l
      WHERE l.user_id = r.user_id
        AND l.contest_id = r.contest_id
        AND l.offset_key = o.key_name
        AND l.channel = 'web_push'
    );
$$;

REVOKE ALL ON FUNCTION public.get_due_reminders(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_due_reminders(bigint) TO service_role;

-- Schedule pg_cron job automatically ONLY when pg_cron, pg_net, and Vault secrets exist.
DO $$
DECLARE
  has_cron boolean;
  has_net boolean;
  has_vault boolean;
  dispatch_url text;
  cron_secret text;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') INTO has_cron;
  SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') INTO has_net;
  SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'supabase_vault') INTO has_vault;

  IF has_cron AND has_net AND has_vault THEN
    SELECT decrypted_secret INTO dispatch_url
      FROM vault.decrypted_secrets
      WHERE name = 'contestbell_dispatch_url'
      LIMIT 1;
    SELECT decrypted_secret INTO cron_secret
      FROM vault.decrypted_secrets
      WHERE name = 'contestbell_cron_secret'
      LIMIT 1;

    IF dispatch_url IS NOT NULL AND cron_secret IS NOT NULL THEN
      PERFORM cron.unschedule('contestbell-dispatch-reminders')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'contestbell-dispatch-reminders');

      PERFORM cron.schedule(
        'contestbell-dispatch-reminders',
        '* * * * *',
        format(
          $job$
          SELECT net.http_post(
            url := %L,
            headers := jsonb_build_object(
              'Content-Type', 'application/json',
              'Authorization', 'Bearer ' || %L
            ),
            body := jsonb_build_object('source', 'pg_cron')
          );
          $job$,
          dispatch_url,
          cron_secret
        )
      );
    END IF;
  END IF;
END
$$;
