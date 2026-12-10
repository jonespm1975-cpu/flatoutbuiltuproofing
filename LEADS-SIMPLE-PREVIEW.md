# Flat Out Roofing Leads — simplified preview

This branch keeps the existing site route: the four roofing pages already send visitors to roofing-connect.html. The homepage artwork, four roofing panels, navigation and current payment arrangements are not changed.

## First release scope

1. Customers submit one simple roofing project enquiry.
2. Roofers register their trade, area and availability.
3. The owner reviews every submission in a private, authenticated queue.
4. Only owner-approved, consented listing summaries can be displayed. Contact details remain private and are shared only under the selected permission.

No bidding, subscriptions, paid lead credits, worker marketplace, messaging, image uploads, or automatic referral dispatch are included in this first cut.

## Safety / release status

- This page is a noindex development preview. The forms are deliberately PREVIEW_ONLY; they validate locally but do not send or store personal data.
- The Edge Function source and schema are included under supabase/preview/ and target only the isolated test project documented in the related review.
- The deployed test Edge Function is fail-closed until hosted ingress IP-header verification and the rate-limit secret are configured. Do not remove that guard to make a test pass.
- Owner moderation requires a test owner Auth user and server-side MARKETPLACE_OWNER_USER_ID; these are not configured yet.
- Do not put service-role keys or email tokens in browser files, and do not configure live Stripe or production Supabase for this preview.
- Before production: complete the hosted security test, configure server secrets, create the owner identity, verify customer and roofer flows, verify contact delivery, review privacy/terms, perform phone/desktop QA, then obtain explicit approval to merge and publish.
- Remove the preview-only banner/noindex and switch the endpoint to a separately prepared production deployment only after all release gates pass.

## Test evidence

Run node --check marketplace-leads.js, node scripts/test-leads-simple-preview.mjs, Deno type-check/tests, and the disposable PostgreSQL schema/permission test. The public GitHub branch contains source only; it must never contain real customer records or credentials.

## Verified isolated-project status — 10 December 2026

- The isolated Supabase project is active; the deployed `marketplace-intake-preview` Edge Function is active at version 3.
- The customer and roofer forms, and the owner review page, point to the same isolated Supabase project. The two-form UI and owner-page JavaScript passed source-level syntax/structure checks in this review.
- The four marketplace tables currently contain no records. The test project's Auth user count is zero, so the owner login cannot yet succeed.
- The `roofing-marketplace-private` storage bucket exists and is marked private. Public and ordinary authenticated roles cannot execute the marketplace RPC functions; the service role can.
- Row-level security is enabled on the marketplace tables and direct table grants to public roles are revoked. Supabase's informational “RLS enabled, no policy” notices reflect this deliberate deny-by-default setup.
- No `pg_cron` job is installed yet. The retention worker therefore is not scheduled and must be configured and tested before private records are accepted.
- The intake function remains fail-closed until the hosted ingress-header verification and rate-limit secret are configured. Owner moderation also still needs a test Auth identity and server-side owner ID.
- Full hosted form-to-database, owner moderation, contact-delivery, retention and mobile-browser tests have not passed yet. Do not treat source checks as an end-to-end release approval.
