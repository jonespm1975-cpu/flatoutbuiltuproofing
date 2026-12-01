# Membership release preparation — 25 November 2026

Owner authorised implementation and eventual activation. Not a release approval for incomplete safeguards. Checkout, portal, email sender, membership webhook and UI remain disabled. Do not create a real subscription during testing.

## Candidate customer terms (version membership-2026-11-24-v1, unapproved release)

Learning Pass — £5 per month, billed immediately and automatically every month until cancelled. UK consumers only. Seller: Paul Jones trading as Flat Out Built-Up Roofing. Seller legal contact address is shown only on the published Terms page. Contact: flatoutbuiltuproofing@gmail.com. Stripe processes payment. No VAT is added while the seller is not VAT registered. The presently verified membership entitlement is the signed-in Voice Learning App for built-up felt roofing. Free resources remain free. Separately purchased courses remain separate; the 24 specialist courses are not included or offered until independently released. Internet, a compatible browser and JavaScript are required; voice features depend on browser/device permissions. Educational content is not a competence certificate. Cancel future renewals through My Learning or email the business; access continues until the end of the paid period. You may request a full refund of your initial £5 within the 14-day cancellation period beginning the day after entering the contract, even if you requested immediate access or used the service. On processing that cooling-off cancellation, membership ends and the initial payment is refunded via the original method within 14 days of notice, without charge. Statutory cancellation, refund and faulty-content rights are not affected. To request cancellation or refund, email the business with account email, subscription reference if known, and a clear request; never send card details. Separately purchased course access is not affected.

The legal contact address remains only on the published Terms and refunds pages where it is required. The only membership entitlement independently verified is Voice Learning App; do not imply the 24 specialist courses or other paid lessons are included. Confirm intended broader scope before publishing. This text is staged, not a live offer.

## Initial 14-day cancellation / full refund operating procedure

1. Accept cancellation by email or any clear notice; record time of receipt and acknowledge promptly. Do not demand a particular form or card details. Match the request to authenticated customer/subscription and first paid invoice; do not disclose another account's data. If identity is uncertain, request only proportionate verification.
2. Check date of contract acceptance; use the 14-day period beginning the day after contract entry and retain statutory extensions and remedies. Do not reject solely because the customer used content. Verify actual first GBP 500 payment and that no refund is already pending or completed.
3. In Stripe Dashboard, an authorised owner cancels that specific membership immediately for cooling-off requests and issues a full initial-payment refund via the original payment method. Confirm no subsequent renewal remains scheduled. Do not refund separately purchased courses or create a second refund. If a step fails, mark for reconciliation; do not retry blindly.
4. Verify signed cancellation webhook and Supabase denied membership entitlement. Check independently purchased access remains. Confirm Stripe refund status before telling the customer it completed; send durable cancellation/refund acknowledgement and retain evidence securely. Refund within 14 days of notice; escalate exceptions immediately. This manual process is not yet exercised end-to-end; no actual refunds performed by this change.
5. Normal recurring cancellation remains end-of-period, with access retained. Complaints and statutory faulty-content rights are separate.

## Release gates

- Exact entitlement list, complete seller identity/address and consistent public terms, refund page and account UI. The new UI is hidden behind MEMBERSHIP_UI_RELEASE_APPROVED=false.
- Candidate contract row remains approved_at NULL until exact final customer text is verified; don't use that timestamp to bypass testing.
- Test actual £5 sandbox checkout, consent, first invoice, membership email delivery and verified callbacks; cancellation and full refund, expiry and independent course access. Existing isolated tests are not a provider integration test.
- Membership sender requires separate send-scoped scheduler authorization and tested no-duplicate protection. Existing course worker must remain unchanged.
- Continue to comply with the Consumer Contracts Regulations 2013 and Consumer Rights Act 2015 as applicable. The Consumer Subscription Contracts (Cancellation and Information) Regulations 2026 and relevant DMCCA subscription-contract rules are enacted and come into force on 1 January 2027. They apply to relevant consumer subscription contracts entered into on or after commencement. Before taking new subscription contracts on or after that date, verify the complete pre-contract information, cooling-off process, renewal reminders, easy cancellation/exit route, and durable end-of-contract notices. Official guidance: https://www.gov.uk/government/publications/subscription-contracts ; commencement/application: https://www.legislation.gov.uk/ukdsi/2026/9780348287912/part/1/data.xht?view=snippet&wrap=true .
- Only after gates pass: approved contract snapshot, coordinated release, verify rollback route and no unapproved charges. Supabase Free; no retired email provider.

## Follow-up implementation status — 1 December 2026

A read-only review of the current deployed code found the live membership UI release switch set to true in `members.html`. The production checkout, billing portal and membership webhook Edge Functions are deployed and each contains a release boolean set to true. Each also has a separate runtime environment-variable gate (checkout, portal and fulfilment respectively). Those secret environment-variable values are not exposed by this read-only audit, so actual live checkout, portal and fulfilment readiness cannot be certified from code alone.

The connected live Stripe account currently has no live subscriptions, no refunds and no disputes. The membership confirmation outbox is empty. No live membership transaction or real customer email was created during this audit.

Before describing the £5 membership lifecycle as fully verified, complete an owner-authorised sandbox subscription purchase, automatic access check, cancellation-at-period-end check, failed-renewal/failed-payment handling check, cooling-off cancellation/refund check, preservation of separately purchased course access, and Postmark confirmation/delivery callback. Do not run a live £5 checkout or change runtime release switches as part of a read-only audit.

## Payment failure and dispute code review — 1 December 2026

The live £5 membership Stripe webhook endpoint is enabled and subscribed to `invoice.payment_failed`, subscription changes, refunds, disputes and early-fraud-warning events. Static code review confirms signed-event and live-mode checks, canonical subscription retrieval, payment-evidence checks, and reconciliation against the recorded user/reservation/terms. If an invoice is not paid, the code changes an otherwise-active subscription to `past_due`; the membership access check grants access only for `active` subscriptions without a payment hold. Full refunds of the initial £5 invoice trigger a membership cancellation; qualifying refunds, disputes and early-fraud warnings place access on hold pending reconciliation. This is a code review, not a live failure-event test.

The live Stripe account currently shows zero live subscriptions, zero refunds, zero disputes and no failed-payment events. Therefore no real failed renewal existed to replay or repair during this audit.

The 24-course specialist checkout and webhook functions both retain `RELEASE_APPROVED=false`. Their Stripe webhook endpoint is enabled, but the functions refuse checkout/fulfilment while the code lock and separate runtime gate are not approved. Keep that lock in place until the required independent technical/NFRC review and signed sandbox tests are complete.
