-- OPT-IN TEMPLATE ONLY. This file is not executed by the preview workflow.
-- Do not run this against production until the marketplace has been explicitly approved,
-- deployed and tested in a non-production Supabase environment.
--
-- Before scheduling, create these named secrets in Supabase Vault:
--   marketplace_project_url       https://<project-ref>.supabase.co
--   marketplace_publishable_key   the project's sb_publishable_... key
--   marketplace_retention_secret  a new high-entropy random secret
-- Set the identical marketplace_retention_secret as the Edge Function secret
-- MARKETPLACE_RETENTION_SECRET. Never commit any of those values to GitHub or chat.
--
-- verify_jwt=false is scoped to this endpoint only. The endpoint uses the
-- publishable key for gateway identification and its separate
-- x-marketplace-retention-secret header for the purge action.

do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'marketplace_project_url') then
    raise exception 'Create the marketplace_project_url Vault secret before scheduling.';
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'marketplace_publishable_key') then
    raise exception 'Create the marketplace_publishable_key Vault secret before scheduling.';
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'marketplace_retention_secret') then
    raise exception 'Create the marketplace_retention_secret Vault secret before scheduling.';
  end if;
  if exists (select 1 from cron.job where jobname = 'flat-out-marketplace-retention') then
    raise exception 'The flat-out-marketplace-retention job already exists; inspect it before changing it.';
  end if;
end;
$$;

select cron.schedule(
  'flat-out-marketplace-retention',
  '17 3 * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'marketplace_project_url')
        || '/functions/v1/roofing-marketplace-api',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'marketplace_publishable_key'),
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'marketplace_publishable_key'),
        'x-marketplace-retention-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'marketplace_retention_secret')
      ),
      body := jsonb_build_object('action', 'purge_retained_data'),
      timeout_milliseconds := 30000
    ) as request_id;
  $job$
);

-- Verify the schedule:
-- select jobid, jobname, schedule, active from cron.job
-- where jobname = 'flat-out-marketplace-retention';
--
-- Disable only after checking the returned jobid:
-- select cron.unschedule(<jobid>);
