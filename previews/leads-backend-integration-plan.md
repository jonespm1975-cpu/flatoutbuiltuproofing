# Leads dashboard backend integration plan

Status: read-only assessment and implementation plan. No production database changes were made.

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

## Not done

No tables, policies, functions, keys, users, payments, live forms, production pages or homepage assets were changed. This document is a plan for a later reviewed implementation, not evidence that the dashboard is already connected.
