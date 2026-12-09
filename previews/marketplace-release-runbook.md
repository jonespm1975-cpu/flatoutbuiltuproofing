# Roofing Marketplace — next-stage release runbook

Status: private preview only. No marketplace schema, function, bucket, secret or Cron job has been deployed to production.

## Ten readiness tasks

1. **Production boundary checked (read-only).** The connected Supabase project is healthy. Marketplace tables and the marketplace Edge Function are absent from production. The existing project already has `pg_cron`, `pg_net`, Vault and `pgcrypto` installed. No production changes were made.
2. **Retention logic isolated.** Seven-day date eligibility, secret comparison, keyed HMAC-SHA-256 rate-limit fingerprints and safe photo-path selection are in a dedicated module with unit tests. Visitor rate-limit fingerprints use the server-side service key and are pruned after 24 hours.
3. **Retention edge cases covered.** Deno tests cover the exact seven-day boundary, listings expiring without a moderation timestamp, invalid dates, incorrect/empty secrets, malformed paths and duplicate image paths.
4. **Cron ingress handled safely.** The retention action authenticates with its private secret before the public-request trusted-IP requirement. Browser actions still fail closed if Supabase ingress does not supply the trusted client IP.
5. **Due records selected correctly.** A service-role-only invoker RPC filters by `coalesce(retention_started_at, expires_at)` before limiting the batch to 500, so newer active listings cannot crowd out older records due for purge. A separate service-role-only RPC removes temporary rate-limit fingerprints older than 24 hours.
6. **Image deletion scope tightened.** The worker accepts only generated JPEG, PNG or WebP filenames in the exact listing folder; it does not pass arbitrary stored paths to Storage deletion.
7. **Guest JWT configuration isolated.** `verify_jwt=false` is scoped to `roofing-marketplace-api` only. Owner queue and moderation continue to require a valid Supabase Auth user matching the owner secret; retention requires a separate Edge Function secret.
8. **Vault/Cron setup documented.** The opt-in SQL template stores no secrets, checks for the named Vault entries and schedules a daily call. It has not been executed. Supabase recommends Vault with `pg_cron` and `pg_net` for scheduled Edge Function calls. Supabase notes that decrypted request headers can be visible in the `pg_net` request queue while a call is pending; limit database access appropriately, use a high-entropy retention secret, and rotate it if exposure is suspected.
9. **Consent and retention disclosures added to preview.** Customer, company and tradesperson forms explain the planned seven-day period; the direct-contact form explains the planned removal of the message and sender details.
10. **CI expanded.** The workflow now covers preview pushes, pull requests to main and manual dispatch, with Deno type-checking, Deno unit tests and Python privacy/security regression checks. It does not deploy.

## Before any test-environment setup

- Keep this PR in draft until its branch has been refreshed against current `main` and merge conflicts (if any) have been reviewed.
- Use a dedicated non-production Supabase environment before testing a deletion worker. Do not run the retention SQL template against the existing live project.
- Set `MARKETPLACE_RETENTION_SECRET` in Edge Function secrets and the identically valued `marketplace_retention_secret` in Vault. Generate a unique, high-entropy value outside GitHub and chat.
- Store the test project URL and publishable key in Vault using the names shown in the SQL template.
- Confirm the function has `verify_jwt=false` only for this guest endpoint; never change Stripe, membership, course, receipt or webhook function settings.
- Deploy the marketplace migration and function only after separate explicit approval. Run test submissions for all three pathways, photo upload, moderation, direct-contact email, unauthorised requests and seven-day cleanup before public launch.

## Scheduled operation

The SQL template schedules the worker daily at 03:17 according to the project's Cron timezone. The worker checks a maximum of 500 due listings per run and reports processed/skipped counts. Confirm the project's timezone and inspect Cron run history during test validation. Do not infer successful cleanup from a successful HTTP request alone; verify that expected records and Storage objects are absent in the test project.

## Production protection

The branch changes do not alter the live homepage, navigation, GitHub Pages configuration, live Supabase schema, storage buckets, secrets, functions, Postmark, Stripe, membership, course access or customer records. No real customer data should be entered into the static previews.
