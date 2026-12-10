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
