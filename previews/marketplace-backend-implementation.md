# Roofing Marketplace backend implementation — staged preview

Status: implementation source is staged on `preview/complete-leads-solution` only. Nothing has been deployed or applied to the production Supabase project.

## What is now in the branch

- `supabase/migrations/20261209220000_roofing_marketplace_foundation.sql`: separate listing, private-contact and moderation-audit tables; RLS; no direct browser-role table privileges; service-role-only invoker RPCs; private rate-limit state; and a private photo bucket.
- `supabase/functions/roofing-marketplace-api/index.ts`: guest project, vacancy and tradesperson submissions; approved public listings; protected contact relay; private photo uploads; and owner-only queue/review actions.
- `previews/roofing-marketplace.html`: the Leads marketplace UI with three submission forms, customer project cards, company vacancy cards, worker profiles and direct contact forms. Each journey is wired to the staged function endpoint in source. It clearly warns that the backend is not deployed and must not receive real data yet.
- `previews/marketplace-moderation.html`: a separate no-index owner moderation screen. It checks the existing signed-in owner account in the browser and the Edge Function independently verifies the access token and server-side owner ID before returning private queue data or changing a listing status.
- `auth.js`: the secure sign-in return allowlist now recognises the private moderation preview route.
- `scripts/check-roofing-marketplace.py` and `.github/workflows/roofing-marketplace-preview.yml`: non-deploying source checks covering the backend, form wiring, owner controls, privacy boundaries and API actions.

## Security and data handling

- The existing `roofing_project_enquiries`, `community_trade_profiles` and `roofing_partner_registrations` tables are not altered.
- New marketplace data is separate. RLS is enabled and browser roles have no direct table permissions; the service-role key is used only inside the Edge Function, never in browser code.
- Public listing queries return only approved, unexpired listing fields. Customer names and email addresses are excluded.
- New submissions default to pending and are not published until moderation. The owner queue is a separate server action that returns private contact fields only after Supabase Auth verifies the user against the server-side `MARKETPLACE_OWNER_USER_ID` secret.
- Owner approve/reject actions call an atomic, audited status-transition RPC. No owner UUID is used as the server-side authority in a public browser request.
- Photos are stored in a private bucket, with short-lived signed URLs returned only to the owner queue or on approved public listings. Uploads are limited to four JPEG/PNG/WebP images, 4 MB each, with MIME and file-signature checks.
- Requests have a body-size cap, official-origin check, honeypot and database-backed rate limits. Per-IP limits use the client IP supplied by Supabase hosted ingress (`cf-connecting-ip`) only; untrusted proxy-header fallbacks are rejected. This does not require a separate Cloudflare account or configuration.
- Contact messages are stored privately and relayed through Postmark only when `POSTMARK_SERVER_TOKEN` and `POSTMARK_FROM_EMAIL` are configured as Edge Function secrets. The sender address is set as Reply-To, so listing owners can reply directly. Provider requests time out after eight seconds; provider/network failure is recorded as failed without losing the enquiry. No Resend integration is present.
- If Postmark is not configured, the endpoint reports that the message is recorded but not delivered.

## Approved private-data retention policy

The owner has approved a **7-day retention window** after a listing is closed, rejected or expires. The migration records when a listing enters a terminal moderation state; for an approved listing that simply expires, the expiry timestamp starts the window. After the seven days, the retention worker removes the private photo objects from the private Storage bucket, deletes contact-message records, clears the listing contact name/email and photo paths, and records a purge timestamp. Public listing text is retained as a separate, non-contact listing record; expired/closed/rejected listings remain excluded from public results.

The worker is protected by the server-side `MARKETPLACE_RETENTION_SECRET` and is designed for a scheduled Supabase Cron invocation. It must be configured with a secret stored in Supabase Vault and tested in a non-production environment before launch. If photo deletion or database cleanup fails, the listing is not marked purged and can be retried. No automatic schedule or secret has been configured in production.

## Remaining before any live launch

1. Review and explicitly approve the SQL migration before applying it to the existing Supabase Free project.
2. Configure the guest-intake Edge Function's gateway JWT verification appropriately. Guest submission requires gateway verification to be disabled for this function; the function itself validates a real Supabase JWT for the owner-only queue and moderation actions. This is a security-sensitive setting and must be reviewed.
3. Configure `POSTMARK_SERVER_TOKEN`, `POSTMARK_FROM_EMAIL` and `MARKETPLACE_OWNER_USER_ID` as Supabase Edge Function secrets. Confirm the Postmark sender and outbound stream are verified. Never paste secrets into GitHub or chat.
4. Deploy only to an approved test environment first, then verify guest submission, image upload, spam/rate limiting, owner queue, approve/reject audit, approved listing visibility, direct email, Reply-To and unauthorised access denial.
5. Configure and test the seven-day retention worker schedule in the approved test environment. The source is ready, but no production secret, Cron job or deployment has been configured.
6. Review privacy notice, consent wording, moderation standards, terms and marketplace liability.
7. Complete iPhone and desktop testing, then obtain explicit approval before merging to `main` or publishing.

## Deployment boundary

The migration has not been executed. The Edge Function has not been deployed. No production bucket, table, policy, secret, email setting, Stripe setting, payment or live website file has been changed. The pull request remains draft.
