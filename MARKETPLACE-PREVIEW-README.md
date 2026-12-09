# Flat Out Roofing Marketplace — private-build preview (public branch)

**Branch:** `marketplace-preview`  
**Repository visibility:** Public — this branch is isolated from `main`, but is not private to GitHub viewers.  
**Live website:** Unchanged; nothing has been published to `main` or GitHub Pages.  
**Supabase:** Existing Free project only; no paid branch, new project or production migration created.

## What this branch now contains

- `marketplace-preview.html`: branded responsive marketplace page using the existing Flat Out logo and black / carbon / antique-gold styling.
- `roofing-main-repair.js` and `index.html`: the Leads call-to-action on each of the four roofing discipline pages opens this marketplace preview. The existing homepage artwork and the live Leads card layout are not redesigned.
- Five clearly separated marketplace journeys:
  1. **Find roofing work** — example job cards with area and discipline filters.
  2. **Post a roofing job** — guest form, outward postcode, short description, local photo previews and separate email / phone permissions.
  3. **Find a contractor** — example directory cards showing the customer-to-company route.
  4. **Find skilled labour** — larger-company workforce requests and sample trade-profile discovery cards.
  5. **I'm available for work** — tradesperson profile and example company opportunities, with independent contact choices.
- Customer phone/email and worker phone/email are not shown on public example cards. No full address is requested.
- `supabase/preview/marketplace_schema.sql`: proposed private tables, private image bucket, aggregate usage-event schema, server-only write functions and a server-side rate limiter.
- `supabase/preview/marketplace-intake-preview/index.ts`: proposed guest-intake Edge Function source with origin allow-list, input validation, contact-choice enforcement, honeypot and rate limiting.
- `scripts/audit-marketplace-preview.mjs`: dependency-free source audit for the preview, integration link and key privacy boundaries.

## Current preview behaviour

The page navigation, job filters, form validation, independent contact-method choices and local image previews work in the browser. Marketplace tabs support touch, mouse and keyboard navigation. The forms deliberately show a demonstration confirmation only; no information is saved, sent, uploaded or published.

The preview examples are labelled as sample records. They are not actual roofing jobs, applicants, workers or approved companies.

## Backend foundation and release boundary

The SQL file is proposed only and has **not** been executed. The Edge Function has **not** been deployed. The preview page does not call the Edge Function. No new Supabase tables, policies, buckets, triggers or settings have been added to the live project. The current backend source is an intake foundation, not a complete live marketplace API.

Before real use, the remaining implementation must add and test:
1. Secure guest intake and email verification / anti-abuse controls in an isolated test environment.
2. Authenticated, owner-approved company discovery and controlled customer contact, enforcing each customer's exact email / phone permissions.
3. Approved trade-profile discovery and a two-way contact relay that honours each worker's chosen method.
4. Private signed photo-upload and short-lived photo-view flows, with server-side file validation; the browser preview only validates and displays local files.
5. Moderation, reporting, retention/deletion and audit controls, plus privacy notice / terms updates.
6. Automated tests for RLS denial, unauthorised providers, consent mismatch, rate limits, file validation and cross-user access.
7. Postmark delivery configuration using the already-approved Postmark service, after sender/domain settings are verified. No other email provider is introduced.\n8. Public approved-listing feeds, consent-aware direct-contact relay, owner moderation, and privacy deletion/retention endpoints; these are not connected in this preview.

The staged usage table stores only event name, section, source category and timestamp; it does not store job descriptions, contact details or photographs. It is not recording live events yet. The live site's existing analytics and enquiry systems remain unchanged.

## Automated preview checks\n\nThe `Roofing marketplace preview checks` workflow runs the browser-source/privacy audit, JavaScript syntax checks, Deno type-checking, and a disposable PostgreSQL test of the proposed private schema, RLS and service-role permission boundaries. Passing these checks verifies the isolated preview source and schema fixture only; it does not prove a live Supabase deployment, Postmark delivery, photo upload, direct contact or production security.\n\n## Safety and commercial boundaries

- The existing `roofing_project_enquiries`, `community_trade_profiles` and `roofing_partner_registrations` foundations are not altered by this branch.
- Existing Stripe, Postmark, membership, course access, authentication, security policies and live website remain unchanged.
- No lead fee, payment, commission, job contract or automatic endorsement is introduced.\n- This pull request is a commit-ready preview only after its CI checks pass. It is not a production release and must not be merged into the live website until the outstanding live-service, moderation, contact, retention and legal gates have passed.
- Businesses and workers must be approved before direct contact is activated. A directory listing is not proof of insurance, qualifications, right to work or competence.
- Customer and worker personal data, job photographs and private messages must never be committed to this public repository.
- No public home or business address is requested or displayed.

## Review links

- [Marketplace preview source](https://github.com/jonespm1975-cpu/flatoutbuiltuproofing/blob/marketplace-preview/marketplace-preview.html)
- [Branch comparison with main](https://github.com/jonespm1975-cpu/flatoutbuiltuproofing/compare/main...marketplace-preview)
