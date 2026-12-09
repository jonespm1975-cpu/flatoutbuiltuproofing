# Roofing Marketplace — isolated implementation preview

**Branch:** `marketplace-preview`  
**Visibility:** Public GitHub repository / public preview branch  
**Live status:** Not published to the live website  
**Supabase:** Existing Free project; no paid branch or new project created

## What is in this preview

- `marketplace-preview.html`: responsive black / carbon / antique-gold three-journey UI:
  - customer guest project post, postcode area, description, photo selector and separate email + phone consent;
  - larger-company workforce request for operatives, gangs, labourers and specialist subcontractors;
  - worker/tradesperson availability profile with explicit discoverability and contact choices.
- `supabase/preview/marketplace_schema.sql`: proposed private-schema tables, private photo bucket, deny-by-default browser access and atomic server-side rate limiter.
- `supabase/preview/marketplace-intake-preview/index.ts`: draft server intake for customer requests, company workforce requests and trade profiles.

## Safety boundaries

Nothing in this branch changes `main`, GitHub Pages settings, the production website, the current Supabase schema, existing RLS policies, Storage buckets, Edge Functions, Stripe, Postmark, membership or course access.

The HTML page is a visual/demo preview only. Its forms validate locally and show a demo confirmation; they do not call Supabase, save information, upload images or send email. The Edge Function is source code only and is not deployed. The SQL is a proposal only and has not been executed.

The existing public repository contains source code. Customer contact details, job descriptions, worker details and photographs must remain in private Supabase storage/tables and must never be committed to GitHub.

## Remaining before any live activation

1. Complete secure signed photo-upload and photo-view flows for the private `marketplace-photos` bucket.
2. Complete authenticated company/contractor discovery and contact hand-off, enforcing customer email **and** phone consent and each worker's chosen contact method.
3. Add moderation, profile approval, retention/deletion controls, privacy notice wording and abuse reporting.
4. Add automated tests for guest submissions, company requests, trade profiles, contact permissions, RLS denial, rate limits, invalid files and cross-user access.
5. Configure only the required secrets and exact production origin after owner review.
6. Review a full iPhone preview and obtain explicit approval before deployment.

No lead fees, payment collection, commission or automatic introduction is included. The marketplace records operational usage only; the owner is not responsible for arranging jobs.
