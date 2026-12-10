# Marketplace isolated hosted test record — 10 December 2026

Scope: the dedicated Supabase Free test project `flat-out-marketplace-test` (`fmnmnpolngtchtdtexrl`) only. No production project, website, Stripe setting, course, membership or real customer record was changed.

## Verified directly against the isolated database

A synthetic test was run inside one SQL transaction and rolled back. The transaction completed without an assertion failure. It exercised:
- refusal to contact a listing before approval;
- pending-to-approved and approved-to-closed moderation transitions;
- allowed email contact recording;
- refusal of phone contact when the listing owner had not enabled it;
- refusal of contact after closure;
- seven-day private-data cleanup, including contact-row deletion and clearing contact fields/photo paths;
- rate limiting at and above the configured request threshold.

A separate privilege check confirmed:
- `anon` cannot select marketplace listings;
- `authenticated` cannot select marketplace listings;
- `anon` and `authenticated` cannot execute the moderation RPC;
- `service_role` can perform the server-side insert and moderation operation.

Project checks also confirmed all five marketplace tables have RLS enabled, the private photo bucket is private and size/MIME constrained, no marketplace browser-role grants exist, the Supabase warning-level security/performance/health issue check returned no findings, and no test data remained after rollback.

## CI verification

GitHub Actions run **48635604190** completed successfully on 10 December 2026. The JavaScript syntax check, marketplace source/privacy audit, Deno type-check, HMAC tests, all five image-metadata regression tests, disposable database schema apply/reapply, RLS and role-permission tests all passed.

## Still blocked / not claimed as tested

- Hosted trusted-IP header sanitisation remains unproven; `MARKETPLACE_TRUSTED_IP_HEADER_VERIFIED` must stay unset and user-facing API actions remain fail-closed.
- No owner Auth user exists yet; owner moderation login cannot be tested.
- Postmark secrets are not configured; no delivery was attempted or claimed.
- The retention secret is not configured and no Cron job is scheduled. The database retention function was tested, but scheduled invocation was not.
- Hosted photo upload and signed owner viewing have not been tested.
- The public preview remains demonstration-only and is not connected to the API.

Do not merge, deploy, enable live submissions, or add homepage navigation until the remaining security, identity, email, hosted upload, retention schedule, legal/privacy and device-QA gates pass and the owner explicitly approves production release.
