# Flat Out Roofing Marketplace — isolated preview and backend candidate

**Branch:** `marketplace-preview`  
**Repository visibility:** Public. Do not store real customer records, contact details, photographs, worker profiles, secrets or private messages in this repository.  
**Production website:** Unchanged. This branch has not been merged into `main` or published through GitHub Pages.  
**Supabase:** Production Free project not modified. A separate Free test project (`flat-out-marketplace-test`, eu-west-2) has the marketplace schema, private photo bucket, `marketplace-intake-preview` Edge Function v3, and the `pg_net`/`pg_cron` extensions enabled. The non-secret project URL and publishable key are stored in Vault; the private retention token, Postmark sender credentials, owner Auth user and retention schedule remain unconfigured. No real customer data has been added.  
**Payments and email:** Stripe and existing membership/course payments are untouched. Postmark remains the only proposed email provider; no credentials were added and no email has been sent.

## What this preview contains

- `marketplace-preview.html`: responsive black / carbon / antique-gold page using the existing Flat Out identity and logo. The preview carries a `noindex,nofollow` directive so it is not presented as a public search landing page.
- `marketplace-owner.html`: separate noindex owner moderation console with memory-only Supabase Auth, owner-only server queue and approve/reject actions. It contains only a public publishable key; owner identity is checked server-side. The page is not linked from public navigation.
- Five connected UI journeys: browse roofing work, guest customer project post, contractor discovery, company workforce requests, and tradesperson availability.
- `roofing-main-repair.js` and the minimal cache-bust reference in `index.html`: the Leads call-to-action on the four existing roofing panels points to this preview. Existing homepage artwork and the four-panel presentation are preserved.
- Customer project, company vacancy and tradesperson forms have a named field contract matching the staged Edge Function. Each separately records publication, processing, accuracy/authority and email/phone contact choices.
- The browser preview includes postcode-area validation (including two-character outward districts such as M1), local-only photo previews, accessible keyboard tab control, and explicit demo-only submission messages. The preview does **not** submit or send any information.

All cards and opportunities on the page are fictional demonstrations, not real vacancies, roofing jobs, companies or workers.

## Staged server-side implementation

The source below is the staged server implementation under `supabase/preview/`. It is deployed to the isolated test project, but it is **not connected to the browser preview**. The public-facing preview remains demonstration-only and does not submit or send information.

- `supabase/preview/marketplace_schema.sql`: marketplace-only listing, contact, rate-limit, moderation-audit and aggregate usage tables. Browser roles are revoked; RLS is enabled; write/read access is reserved for the server role. The rate-limit and moderation RPCs are security-invoker functions restricted to that server role.
- `supabase/preview/marketplace-intake-preview/index.ts` and `crypto.ts`: candidate server endpoints with a tested HMAC-SHA-256 rate fingerprint for guest project/vacancy/tradesperson intake, approved and unexpired public listing feeds, owner queue, owner moderation, contact routing, aggregate activity events and seven-day personal-data cleanup. The scheduled purge uses its own secret and does not depend on browser ingress headers; its query selects only records whose retention window has elapsed.
- `supabase/preview/marketplace-intake-preview/image_metadata.ts` and `image_metadata.test.ts`: metadata stripping for JPEG/PNG/WebP and synthetic regression fixtures.
- `supabase/preview/marketplace-retention-cron.sql`: opt-in Vault-backed daily retention schedule. It deliberately refuses to schedule until the isolated URL, publishable key and matching 32+ character retention secret are present in Vault.
- `scripts/audit-marketplace-preview.mjs` and `scripts/test-marketplace-schema.sql`: source/privacy checks and a PostgreSQL fixture intended to run only on a disposable GitHub Actions database.

### Contact, location and photo safeguards in the candidate

- Customer, company and worker contact methods are opt-in separately. A contact action is rejected unless the listing owner has allowed that method.
- Email uses Postmark only, with tracking disabled and bounded network timeout. The customer receives no claim of successful delivery when Postmark has not been configured or reports failure.
- Phone contact reveals the listing phone number only after the owner opted into phone contact and a contact request is made. No SMS provider is used.
- Public listing responses omit private names, email addresses and phone numbers.
- Submissions accept outward postcode districts only; no full street address is requested or stored.
- Photos are stored in a private bucket, up to four images of JPEG/PNG/WebP, no more than 4 MB each. The candidate validates MIME and file signatures, then strips standard JPEG EXIF/IPTC/comment, PNG EXIF/text/time, and WebP EXIF/XMP metadata before storage while retaining image data and colour profiles. Dedicated synthetic regression tests have been added to CI but must pass before this protection is treated as verified. Public listing feeds deliberately return no photo URLs until the sanitiser and full upload journey have passed hosted tests. The owner-only moderation queue can inspect stored images using short-lived signed links.
- Owner moderation requires a verified Supabase user token and a server-side configured owner user ID. Status changes and audit records use one database function.
- Closed, rejected or expired listings enter a seven-day retention window. Contact creation and the database retention scrub now lock the same listing row: a contact is either recorded before cleanup and removed by it, or rejected after the listing closes/is purged. The candidate retention action removes attached photos and atomically deletes contact messages and scrubs private contact fields. The isolated test project now has `pg_net` and `pg_cron` enabled, but no schedule is active: the Vault values and matching Edge Function secret must be configured first. The opt-in schedule template is `supabase/preview/marketplace-retention-cron.sql`.
- Aggregate marketplace insight events are limited to approved event, section and source categories. The event table has no columns for names, email, phone, IP address, message text, job descriptions or photos. The UI is not wired to emit events yet.

## What automated checks mean

The GitHub Actions workflow checks public-page and owner-console source behaviour, form/API field alignment, browser privacy boundaries, Deno types, HMAC and image-metadata regression tests, and a PostgreSQL 16 fixture for schema creation, RLS, browser-role denial, server-role operations, contact-choice constraints and moderation/analytics integrity.

A green run proves only that the staged source and disposable fixture passed those checks. It does not prove:
- that the candidate works against your actual Supabase environment;
- that guest requests can pass the hosted Edge gateway correctly;
- that Postmark sender authentication or real delivery works;
- that private photo upload and signed viewing work in a browser;
- that owner authentication, moderation, contact routing and retention work end to end;
- or that the legal/privacy wording is sufficient for a public marketplace.

### Hosted client-IP verification gate

The candidate rate limiter derives its per-action client fingerprint with HMAC-SHA-256 using the private `MARKETPLACE_RATE_LIMIT_PEPPER`, and reads only `cf-connecting-ip` and deliberately fails closed unless `MARKETPLACE_TRUSTED_IP_HEADER_VERIFIED=true`. Supabase's log-field reference lists this header among captured API Gateway request headers, but log capture by itself does not establish that caller-supplied values are overwritten before reaching Edge Function code. Before setting the flag in an isolated project, deploy a temporary echo probe, call it with a deliberately forged `CF-Connecting-IP` header, and confirm the function sees the actual caller address rather than the forged value. Remove the probe after testing. If the forged value survives, do not enable this candidate rate limiter or launch guest submissions until a trustworthy ingress control is available.

## Required before production release

1. The isolated Supabase Free test project is provisioned and the marketplace schema, private bucket and candidate Edge Function are deployed. Production remains untouched.
2. The owner-only moderation screen is staged in `marketplace-owner.html`; create the dedicated test Auth identity and verify the server-side owner check. Do not put a fixed owner ID or service credentials in browser code.
3. Connect the UI to the API only after the isolated backend is verified. Test all three listing types and both contact preferences, including consent mismatches and unauthorised access.
4. Supabase supplies the reserved `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` values to hosted Edge Functions; do not try to create or override those reserved secrets. After owner review, configure only the custom secrets directly in the isolated Supabase project: `MARKETPLACE_RATE_LIMIT_PEPPER`, `MARKETPLACE_OWNER_USER_ID`, `MARKETPLACE_RETENTION_SECRET`, `POSTMARK_SERVER_TOKEN`, `POSTMARK_FROM_EMAIL`, and optionally `POSTMARK_MESSAGE_STREAM`. Also set `MARKETPLACE_TRUSTED_IP_HEADER_VERIFIED=true` only after the isolated hosted ingress spoof-test below passes; otherwise leave it unset so public requests fail closed. Never put secrets in GitHub or chat.
5. Verify the Postmark sender/domain and authorise a controlled test delivery. No email should be sent before that authorisation.
6. Set up and test the seven-day retention schedule with a secret held in the server environment, plus deletion and backup/retention policy review.
7. Complete spam/abuse, photo content validation, cross-account and race-condition testing; verify retention can scrub contact fields and revoke contact permission; privacy notice, marketplace terms and UK legal review; and iPhone/desktop end-to-end QA.
8. Only after every gate passes should production SQL/functions be deployed and the live Leads navigation be published.

## Protected production boundary

No change has been made to the live Supabase project, its current enquiries/trade-profile/partner data, existing RLS policies, storage buckets, auth, Stripe, Postmark settings, academy courses, membership, or GitHub Pages `main` branch. No charges, emails, lead fees, commissions or live customer contact have been introduced.

**Release status: draft preview / backend candidate.** Keep this pull request in draft and do not merge or deploy until all integration, security, privacy, legal and owner-approval gates are complete.
