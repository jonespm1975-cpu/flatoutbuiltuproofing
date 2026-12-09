# Leads dashboard backend integration plan

Status: Stage 1 dashboard code added to the isolated preview branch. Production database remains unchanged. Owner sign-in and live read-only query still require a browser test with the owner account before release.

## Existing Supabase structures found

The project already has the main records needed for the first owner dashboard. Do not create duplicate tables.

| Dashboard area | Existing source | Current purpose |
|---|---|---|
| Roofing enquiries | `public.roofing_project_enquiries` | Customer project requests, contact email, project details, status, preferred company and recorded sharing consent |
| Sponsor applications | `public.sponsor_portal_applications` | Authenticated sponsor applications, proposed placement, advertising copy, status |
| Partner registrations | `public.roofing_partner_registrations` | Roofing business registrations and approval |
| Showroom enquiries | `public.showroom_enquiries` | Enquiries submitted through the showroom |
| Published sponsor/advertiser cards | `public.showroom_advertisers` | Approved advertiser display records |
| Sponsor logo intake | `public.sponsor_logo_submissions` | Logo and company submissions with review status |
| Sponsor outreach register | `public.owner_sponsorship_register` | Owner-side outreach tracking |

All of the above tables were reported with Row Level Security enabled during the read-only inspection.

## Existing access-policy observations

- Roofing project enquiries have authenticated submit, read and owner-review policies.
- Sponsor portal applications have authenticated submit, read, edit, remove and owner-review policies.
- Partner registrations have authenticated submit/read and owner-review policies.
- Showroom enquiries have authenticated submit/read and owner-review policies.
- Advertiser records allow public reads only for published records; owner management is restricted.
- Sponsor logo submissions are service-role managed in the inspected grants; do not expose direct browser write access.

The inspected owner-review policies use an owner-specific identity check. Before wiring the UI, verify the intended owner account can sign in and that this identity remains correct. Do not replace the current access model with a broad `authenticated` policy.

## Dashboard query contract

1. **Overview counts:** count rows by status from the owner-readable enquiry and sponsor tables. Use exact counts or a small server-side aggregation; do not download full customer records just to count them.
2. **Recent enquiries:** retrieve only the columns needed for the table (id, created_at, roof, work, timescale, status, preferred_company). Fetch contact_email and free-text detail only when opening a specific enquiry.
3. **Enquiry updates:** allow only the owner-authorized update path. Validate status transitions server-side and preserve the existing user_id.
4. **Sponsor applications:** show company, section, placement, status and created_at. Owner approval/rejection must use the existing owner-review policy.
5. **Sponsor placements:** read published advertiser cards from showroom_advertisers. Do not publish an application automatically.
6. **Sensitive fields:** keep customer email, project details and consent metadata out of public pages, analytics events and sponsor views. Share a lead with a third party only where the recorded consent and applicable privacy notice allow it.
7. **Auditability:** record owner actions (status change, approval, export) in a dedicated audit mechanism before enabling exports or bulk operations.

## Security gates before live dashboard integration

- Confirm owner Supabase Auth identity and recovery route.
- Confirm the browser uses only a publishable key; never embed service_role or secret keys.
- Verify RLS with separate owner, ordinary authenticated user and anonymous sessions.
- Confirm anonymous users cannot read or update enquiries or sponsor applications.
- Confirm an ordinary authenticated user can see only their own submissions.
- Confirm only the designated owner can review all submissions or change approval/status.
- Keep contact data and full enquiry notes out of logs and client analytics.
- Add rate limits, spam protection and retention controls to public submission routes.
- Test exports for owner-only access and minimise exported personal data.

## Stage 1 implementation added

- `previews/owner-leads.html` now contains the private owner sign-in gate and read-only roofing enquiry dashboard.
- Reuses the existing `auth.js` Supabase client and its publishable browser key; no service-role or secret key is embedded.
- Checks the designated Supabase Auth user ID before displaying enquiry data; no owner email address is embedded in the page.
- Reads `roofing_project_enquiries` using the existing owner RLS policy. The list query requests only the reference, date, roof, property, area, work, timescale, status and preferred company. Consent fields are retrieved only for the single enquiry opened in the detail view.
- Loads contact email and free-text project detail only after the owner opens one specific enquiry.
- No insert, update, delete, export, sponsor approval or payment actions are included.
- Uses the existing `login.html` account-recovery route; no public registration is offered on the owner page.

## Read-only security recheck — 2 December 2026

A fresh, read-only check of `public.roofing_project_enquiries` confirmed:

- Row Level Security is enabled.
- The `enquiry_read` SELECT policy allows users to see their own rows and grants the designated owner UUID access to all rows; the dashboard's owner UUID matches that policy.
- The `enquiry_review` UPDATE policy is present, but the authenticated database role has no UPDATE table privilege, so this dashboard remains effectively read-only.
- A simulated authenticated owner session using the designated owner UUID can see 3 enquiries; a separate simulated ordinary authenticated user can see 0. These checks returned counts only, not customer details.
- `anon` has no SELECT privilege.
- `authenticated` has SELECT privilege only; INSERT, UPDATE and DELETE privileges are false.
- The aggregate status query returned 3 records, all with status `new`. No customer email addresses or free-text project notes were read.

The Supabase security advisor also reports existing warnings outside this Leads preview: the public `get_approved_roofing_contractors()` SECURITY DEFINER function is executable by anon/authenticated; `has_active_membership()` and `outstanding_course_orders(owner_view boolean)` are executable by authenticated users; leaked-password protection is disabled. A read-only definition review found that the contractor function returns only approved directory fields, the membership function checks only `auth.uid()`, and `outstanding_course_orders` checks the owner UUID before allowing `owner_view=true` while otherwise limiting results to the caller's own orders. No immediate cross-user data leak was evident from those definitions, but grants and intended exposure still merit a separate review. No function permissions or Auth settings were changed because they may support existing live site features.

## Automated preview checks

A non-deploying GitHub Actions workflow and static safety script were added to the preview branch. The run on commit `34aeae7096f69d5a156ba81ae44c996b42e4bec5` completed successfully: all 14 checks passed. The checks cover owner UUID verification, anonymous-session rejection, publishable-key-only browser configuration, no hardcoded owner email, minimal list fields, one-record detail retrieval, no enquiry write methods, safe text rendering, noindex, the public-staging disclaimer, iOS back-forward-cache clearing/re-verification and the recovery-route allow-list.

The later dashboard-label-only commit `3a0017bd9682514d264754fcd28a7f2b09e9bc51` also passed all 14 checks. This is static source validation only. It does not replace a real browser sign-in test or a separate-account/RLS test, and it does not deploy the preview.

## Password recovery route correction

The existing login page previously sent a password-reset user back to `members.html`, even when they had started from the Leads sign-in route. The preview branch now stores only the allow-listed destination locally for 30 minutes, restores it after a successful password update, and still sends the reset email to the already-configured `login.html` redirect URL. If browser storage is unavailable, or the recovery link is opened in a different browser/device, the reset request still works but falls back to the safe default route. No Supabase redirect allow-list or Auth settings were changed.

The expanded workflow run on commit `beecaef2fb6bc2e96ca09d37fe382e8be215958f` passed all 22 static checks, including the recovery-path safeguards and JavaScript syntax checks for `auth.js`, the login page and the owner dashboard.

## Public staging limitation

The preview is a static page in a public GitHub repository. The sign-in screen itself is not a hosting-level password wall. The enquiry data remains subject to Supabase Auth, the owner-ID check and database RLS. Do not describe the staging URL as a private website or publish/share it as a confidential page. Do not deploy it until a safe staging-hosting decision is approved.

## Verification still required before release

- Sign in through the preview using the owner's own credentials; never send credentials through chat.
- Confirm the genuine enquiry list and exact status counts load on iPhone and desktop.
- Test a different authenticated account and an anonymous session; neither may view other customers' enquiries.
- Confirm the owner can sign out and that browser back/refresh does not expose cached private records. The page now clears private DOM data on `pagehide` and re-verifies the owner session when restored from the browser back-forward cache; verify this on iOS Safari.
- Confirm the dashboard has no console errors and the current main homepage remains unchanged.

No tables, policies, functions, keys, users, payments, live forms, production pages or homepage assets were changed. The new dashboard is committed only to the unmerged draft preview branch.
