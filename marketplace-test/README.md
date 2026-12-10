# Flat Out Marketplace isolated test

Branch: `marketplace-test-isolated-20261210`

This is a staging-only work area. It must not be merged into `main` or published to the live site until the test flow has passed and the owner has approved release.

## Current isolation safeguards

- `roofing-connect.html` displays an isolated-preview notice.
- The preview does not load `roofing-connect-online.js`, `site-tracking.js`, or the live `auth.js` client.
- The preview does not open an email draft or send/store a submission.
- Existing live website files and the production Supabase project are unchanged.

## Test Supabase project

- Project ref: `fmnmnpolngtchtdtexrl`
- Edge Function: `marketplace-intake-preview` (active, JWT verification disabled; the function implements its own owner check for moderation).
- Private image bucket: `roofing-marketplace-private` (private; JPEG, PNG and WebP; 4 MiB per file).
- Core tables: `roofing_marketplace_listings`, `roofing_marketplace_contacts`, `roofing_marketplace_moderation_audit`, `roofing_marketplace_usage_events`.
- Core tables have RLS enabled and no anon/authenticated table grants or direct public policies. The browser must call the Edge Function; it must never receive the service-role key.

## Required server-side configuration before browser integration

Configure these as Supabase Edge Function secrets in the test project only. Never place their values in GitHub or browser JavaScript:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `MARKETPLACE_OWNER_USER_ID` (the confirmed owner user UUID in this test project)
- `MARKETPLACE_TRUSTED_IP_HEADER_VERIFIED` (must remain unset/false until the hosted ingress spoofing test is independently passed)
- `MARKETPLACE_RATE_LIMIT_PEPPER` (random high-entropy secret)
- `POSTMARK_SERVER_TOKEN` and `POSTMARK_FROM_EMAIL` (optional; configure only after sender identity and test delivery are verified)
- `POSTMARK_MESSAGE_STREAM` (optional)
- `MARKETPLACE_RETENTION_SECRET` (only if the retention worker is separately scheduled and verified)

The current Edge Function deliberately returns HTTP 503 for user-facing actions until trusted ingress IP verification and the rate-limit pepper are configured. Do not bypass this gate or trust caller-supplied forwarding headers.

## Integration contract

The Edge Function accepts POST requests with JSON or multipart form data. Supported actions are:

- `create_project`
- `create_vacancy`
- `create_tradesperson`
- `list`
- `contact`
- `owner_list`
- `review_listing`
- `track_event`

It validates consent, UK outward postcode area, contact permissions, listing type and uploaded image formats. New listings remain `pending` until owner moderation. Public listing responses exclude private contact data and photo URLs.

## Release checks still outstanding

1. Choose a genuine staging origin (GitHub Pages preview or a dedicated test host) and set the function CORS allow-list to that exact origin; do not add broad wildcard origins.
2. Verify the trusted Supabase ingress IP header with a forged-header probe before setting `MARKETPLACE_TRUSTED_IP_HEADER_VERIFIED=true`.
3. Add test-only function secrets and confirm the function returns expected fail-closed errors when any required secret is absent.
4. Implement a test-only browser client that calls this Edge Function contract. Do not reuse the legacy `roofing_project_enquiries` or `roofing_partner_registrations` table client.
5. Test create, pending moderation, public approved listing, contact consent, owner-only moderation, rate limits, image metadata stripping, retention and Postmark in the test project only.
6. Run unauthenticated access checks and confirm no direct table access is possible.
7. Obtain owner review before opening a PR for release. Never merge or publish automatically.

