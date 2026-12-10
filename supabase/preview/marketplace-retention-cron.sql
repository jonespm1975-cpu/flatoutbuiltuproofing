-- Flat Out Roofing Marketplace: seven-day retention schedule
-- TEST PROJECT ONLY. This is an opt-in setup template, not an automatic migration.
-- Do not run until the isolated Edge Function has MARKETPLACE_RETENTION_SECRET set.
--
-- Before running, create these three Vault values in the isolated test project:
--   marketplace_project_url      = https://<isolated-project-ref>.supabase.co
--   marketplace_publishable_key  = <isolated project's publishable/anon key>
--   marketplace_retention_secret = <same random secret configured as the
--                                  Edge Function's MARKETPLACE_RETENTION_SECRET>
--
-- Keep actual values out of GitHub, source files and chat. The publishable key is
-- public by design; the retention secret is not. Never use production credentials here.

DO $schedule$
DECLARE
  v_project_url text;
  v_publishable_key text;
  v_retention_secret text;
BEGIN
  SELECT decrypted_secret INTO v_project_url
  FROM vault.decrypted_secrets
  WHERE name = 'marketplace_project_url';

  SELECT decrypted_secret INTO v_publishable_key
  FROM vault.decrypted_secrets
  WHERE name = 'marketplace_publishable_key';

  SELECT decrypted_secret INTO v_retention_secret
  FROM vault.decrypted_secrets
  WHERE name = 'marketplace_retention_secret';

  IF coalesce(v_project_url, '') !~ '^https://[a-z0-9-]+\.supabase\.co$'
     OR coalesce(v_publishable_key, '') = ''
     OR length(coalesce(v_retention_secret, '')) < 32 THEN
    RAISE EXCEPTION 'Marketplace retention is not configured. Add the three isolated-project Vault values and the matching Edge Function secret first.';
  END IF;

  -- Replace an earlier copy of this schedule rather than creating duplicates.
  PERFORM cron.unschedule(jobid)
  FROM cron.job
  WHERE jobname = 'marketplace-retention-daily';

  PERFORM cron.schedule(
    'marketplace-retention-daily',
    '17 3 * * *',
    $job$
      SELECT net.http_post(
        url := (
          SELECT decrypted_secret
          FROM vault.decrypted_secrets
          WHERE name = 'marketplace_project_url'
        ) || '/functions/v1/marketplace-intake-preview',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'apikey', (
            SELECT decrypted_secret
            FROM vault.decrypted_secrets
            WHERE name = 'marketplace_publishable_key'
          ),
          'x-marketplace-retention-secret', (
            SELECT decrypted_secret
            FROM vault.decrypted_secrets
            WHERE name = 'marketplace_retention_secret'
          )
        ),
        body := '{"action":"purge_retained_data"}'::jsonb,
        timeout_milliseconds := 30000
      ) AS request_id;
    $job$
  );
END
$schedule$;
