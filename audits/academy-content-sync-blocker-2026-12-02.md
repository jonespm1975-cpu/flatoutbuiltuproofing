# Academy content sync and release-blocker audit — 2 December 2026

## Result: release HOLD

This audit was run against the live Supabase project `fhyhshakmvqwzdyannec` and the GitHub release branch `release/200-course-catalogue`. It is a corrective audit: prior PR wording overstated what the production private course store contains.

## Verified live database facts

- `public.academy_course_content_private`: 200 records.
- All 200 are locked; zero checkout-enabled; zero approved; zero marked NFRC-dependent.
- All 200 have four section objects and five assessment entries structurally.
- The 24 replacement records in `internal.specialist_course_replacement_content` are present, but sampled first-24 lesson bodies use a shared generic introduction and assessment stems such as “What is the main learning aim of …?” They are not release-quality subject-specific teaching and assessment.
- The 176 records in `internal.specialist_course_draft_content` are present, but sampled records (BU-07/08, TS-07, MS-07, LA-07) also use a repeated generic introductory paragraph, a generic “main learning aim” question stem and a repeated generic reporting exercise. Four section objects and five questions do not prove distinct teaching.
- The four GitHub JSON packs for courses 07–50 contain richer, subject-focused source material than the sampled database rows. The live private content store is therefore not demonstrably aligned with those pack files. Do not claim the source packs have been synced faithfully until a field-by-field comparison proves it.
- The final exam bank has 400 records, 100 per discipline and 50 source course IDs per discipline. Sampled question stems repeat the same two templates (a discrepancy response and a generic evidence-based decision), with course title substitution. All 400 remain inactive and unapproved.

## What has not been tested

- No authenticated end-to-end learner journey has been demonstrated.
- No verified sandbox purchase-to-entitlement test for these 200 courses has been completed.
- No real learner section timing, quiz pass/fail, completion, pair certificate, member dashboard or final-exam flow has been exercised end to end.
- No 50-question final exam can be released while the bank remains inactive/unapproved.
- No verified final certificate or Postmark delivery journey has been completed for this academy flow.
- Conceptual diagram metadata is not evidence of production-quality subject-specific imagery or photorealistic 3D visuals.

## Required correction sequence

1. Establish one canonical source schema and a deterministic importer for all 200 course packs.
2. Replace the 24 generic replacement records with substantive topic-specific material; rewrite all 176 records to the same quality bar.
3. Compare every imported course field against its canonical source: title, learning outcomes, four sections, exercise/model response, five unique questions, options, answer key and rationale.
4. Replace the 400 final-exam template questions with genuinely distinct scenario-based questions. Ensure two approved candidates per course before activating a bank.
5. Add course-specific visual assets and verify that each course actually renders them in the learner reader.
6. Run content quality gates: normalized lesson-body uniqueness, normalized question-stem uniqueness, option plausibility, answer-key validity, rationale alignment, reference validity, safety scope and no NFRC-dependent content.
7. Run authenticated browser end-to-end tests against a controlled test account and sandbox purchase, including denied access, entitlement, timing, quiz pass/fail, course completion, certificates, dashboard, final-exam prerequisites, 90% pass, failed-attempt 24-hour delay and Postmark event handling.
8. Rebase/resolve the release branch against current main, run CI, inspect the full diff and obtain competent content review.
9. Only then consider release approval, unlocking and checkout. Until then all course records and checkout must remain locked/off.

## Safety and scope

No live Stripe setting, charge, membership billing, customer entitlement, email sending, homepage design or Supabase plan change was made by this audit. No course was approved or unlocked. No NFRC-dependent course content was introduced.