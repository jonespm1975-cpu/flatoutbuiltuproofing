# Roofing Marketplace backend implementation — staged preview

Status: source and migration staged on `preview/complete-leads-solution` only. Nothing in this document has been deployed or applied to the production Supabase project.

## What is now in the branch

- `supabase/migrations/20261209220000_roofing_marketplace_foundation.sql`: dedicated marketplace listings, contact-message and moderation-audit tables; RLS enabled; no direct `anon` or `authenticated` table privileges; service-role-only access; private rate-limit state; service-role-only invoker RPCs for rate limiting and atomic, audited moderation; and a private photo bucket.
- `supabase/functions/roofing-marketplace-api/index.ts`: staged Edge Function source for customer projects, company vacancies, tradesperson profiles, approved public listings, protected contact relay and private photo uploads.
- `scripts/check-roofing-marketplace.py` and `.github/workflows/roofing-marketplace-preview.yml`: non-deploying source-safety checks.
- `previews/roofing-marketplace.html`: the visual journey prototype remains clearly marked as non-functional until the staged backend is reviewed and connected.

## Security and data handling

- The existing `roofing_project_enquiries`, `community_trade_profiles` and `roofing_partner_registrations` tables are not altered.
- New marketplace data is separate. RLS is enabled and browser roles have no direct table permissions; the service-role key is used only inside the Edge Function, never in browser code.
- Public listing queries return approved, unexpired listing fields only. Contact names and email addresses are excluded.
- New listings default to pending moderation and are not visible in public results until approved. The Edge Function's review action validates the Supabase access token with Auth, compares the authenticated user to the server-side `MARKETPLACE_OWNER_USER_ID` secret, and calls an atomic audited status-transition RPC. No owner UUID is hardcoded in public source.
- Customer photos are stored in a private bucket, with short-lived signed URLs returned only for approved listings.
- Uploads are limited to four JPEG/PNG/WebP images, 4 MB each, with MIME and file-signature checks.
- Requests have a body-size cap, origin check, honeypot and database-backed rate limits.
- Contact messages are stored privately and relayed through Postmark only when `POSTMARK_SERVER_TOKEN` and `POSTMARK_FROM_EMAIL` are configured as Supabase Edge Function secrets. The sender address is set as Reply-To, so the listing owner can reply directly. No Resend integration is present.
- If Postmark is not configured, the endpoint reports that the message is recorded but not delivered. It does not falsely tell the sender that an email was sent.

## Remaining before any live launch

1. Review and approve the SQL migration before applying it to the existing Supabase Free project.
2. Configure the public intake function with gateway JWT verification disabled only because it must accept guest submissions; the function applies origin checks, request caps, honeypot and database-backed rate limits, and validates a real Supabase JWT itself for the owner-only moderation action. This configuration must be reviewed before deployment.
3. Confirm the Postmark sender address and message stream are verified and configured as Edge Function secrets. Configure `MARKETPLACE_OWNER_USER_ID` as a server-side Edge Function secret. Do not paste secrets into GitHub or chat.
4. Build the owner-only moderation screen and verify approval/rejection access with the real owner session; ordinary authenticated and anonymous sessions must fail.
5. Connect the preview forms to the Edge Function only after the migration and function are deployed to a safe test environment.
6. Run real tests: guest customer submission, image upload, spam/rate-limit rejection, owner moderation, approved listing visibility, direct contact email delivery, reply-to behaviour, and unauthorised access denial.
7. Decide and implement a documented retention/deletion schedule for contact details and uploaded photographs. The 60-day listing expiry currently hides expired listings but does not automatically delete the stored personal data.
8. Review customer copy, privacy notice, consent wording, moderation standards, terms and marketplace liability before launch.
9. Complete iPhone and desktop testing, then obtain explicit approval before merging to `main` or publishing.

## Deployment boundary

The migration has not been executed. The Edge Function has not been deployed. No bucket, table, policy, secret, email setting, Stripe setting, payment or live website file has been changed. The PR remains draft.
