# Academy work completed and integrity audit — 2 December 2026

## Changes completed in this pass

### BU-01 specialist-course pilot

- Rewrote the four teaching sections for **BU-01 — Built-Up Roof Survey and Condition Reporting** as substantive course-specific teaching.
- Added a scenario-based worked example, reporting exercise, model response and a bespoke visual production brief.
- Replaced the five assessment questions with distinct survey-reporting questions covering visible symptoms versus concealed conditions, photograph traceability, conflicting documents, safe access limits and unsupported repair conclusions.
- Verified section body lengths of 2,166, 2,179, 2,255 and 2,089 characters.
- Verified five distinct question stems and answer positions 2, 0, 3, 1 and 2 (zero-based).
- Content version: `subject-specific-bu01-survey-reporting-v4`.

### Course assessment answer-position integrity

- The course assessment audit found that all 250 questions in each of Tile & Slate, Metal & Sheet and Liquid Applied had the correct answer in option index 0.
- Reordered options for all 750 affected questions while moving the correct-answer index with its answer.
- The resulting database audit reports four correct-answer positions represented in each of the four disciplines.
- Every course assessment question has four distinct options and a valid answer index in the current audit.

### Final-exam bank integrity repair

- A verification pass found the pre-existing final-exam bank was not suitable to release: answer positions were fixed at index 0, and several options were repeated.
- Rebuilt all 400 inactive final-exam rows by taking the first two course-assessment questions, options, answer keys and rationales from the matching private course record. This restored four distinct options and valid answer keys using the course assessment source.
- Final bank coverage remains 100 questions per discipline and two records per course across 50 courses.
- Database verification reports 100 unique stems per discipline, four distinct options per row, valid keys and varied answer positions (BU currently has two represented positions; the other three disciplines have all four).
- New bank content version: `final-exam-rebuilt-from-course-assessment-2026-12-02-v1`.

**Important quality limitation:** this is an integrity repair, not a claim that 400 independently authored, advanced final-exam questions have been completed. The final-exam items are derived from the first two course assessments for each course and therefore require a separate assessment-design pass before technical approval.

## Release controls verified after changes

- 200 private course records remain present.
- 200/200 remain `release_locked=true`, `checkout_enabled=false`, `nfrc_dependent=false`, and `review_status='draft_pending_technical_review'`.
- 400/400 final-exam rows remain `approved=false` and `active=false`.
- No course was unlocked, no checkout was enabled, no learner completion was fabricated and no payment setting was changed.

## Remaining blockers

1. Expand and rewrite the other 199 courses to the BU-01 depth and subject-specific standard. The current v3 records still use shared teaching patterns and are not 30-minute specialist courses.
2. Independently author the final-exam question bank; the current 400 rows are derived from course assessment items.
3. Create and integrate actual high-quality course-specific illustrations and 3D assets; visual briefs are not finished images or models.
4. Perform competent roofing technical review, source/reference checks and answer-key review.
5. Complete authenticated browser-based customer purchase-to-certificate testing, including section timing, quiz pass/fail, paired certificates, 50-course gate, 90% final exam, 24-hour retry lock and Postmark receipt delivery.
6. Rebase and resolve PR #36, run CI and deployment checks, and only then consider a controlled release.

## Release decision

**HOLD — NOT APPROVED FOR CUSTOMER RELEASE.** The repairs improve assessment integrity but do not remove the substantive course-quality, technical-review, visual-production or end-to-end testing blockers.
