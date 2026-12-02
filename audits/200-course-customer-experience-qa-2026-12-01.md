# 200-course academy — customer experience QA checkpoint

Date: 2 December 2026
Branch: `release/200-course-catalogue`
Pull request: #36

## Current curriculum
- 200 general roofing-industry learning courses: 50 each in Built-Up, Tile & Slate, Metal & Sheet, and Liquid Applied.
- Each course has four learning sections, five unique topic-specific course questions, a desk-based activity and reference material.
- The 176 new course files and the first 24 replacement records are connected to the private course-content store.
- Public catalogue data is a concise index of titles and objectives; lesson content and answer keys remain private.

## Secure platform status
- `specialist-course-content` v14 reads the private course-content table, checks release locks and individual paid-course entitlement, and validates the live Stripe payment and payment-risk state.
- Course quiz answer keys are never returned to the browser.
- `academy-learning-engine` v8 verifies signed-in identity, tracks lesson activity server-side, grades course quizzes privately, creates completions and issues paired certificates.
- The branch's `academy-learning-engine/index.ts` was compared byte-for-byte with the currently deployed v8 source; they match.
- My Learning displays owned courses, verified progress, completions, assessment history and certificates.
- Direct learner writes to progress, completion, attempt and certificate tables are denied by database privileges and RLS.

## Final discipline exams
- Four separate 50-question discipline exams are enforced server-side.
- Each exam selects one question from each of the 50 courses, randomizes question order and answer-option order, and requires 90%.
- Failed attempts are blocked for 24 hours; only one active final-exam session is allowed.
- A 400-question draft bank exists: 100 per discipline and two questions per course. All questions are inactive and unapproved pending competent review.

## Release gate
- All 200 courses remain locked, checkout disabled and pending competent content review.
- The final exam remains unavailable until the question bank is reviewed and approved.
- No live course checkout, membership billing, customer entitlements, production email settings or homepage design were changed.
- No learner completion, assessment or certificate records have been fabricated.

## Remaining checks
1. Competent review of the 200 lessons and 1,000 course-assessment questions.
2. Review and approval of the 400 final-exam questions.
3. Authenticated end-to-end testing with a dedicated test learner and non-live payment method.
4. Merge and publish the updated learner pages only after review and test approval.

 
## 2 December 2026 — verified release hold

A deeper read-only audit found that structural counts alone do not establish course quality:

- The 200 courses average approximately 450 words including exercises (426–569 range), not a verified 30-minute learning session.
- After normalizing course titles out of question stems, each of the five course-assessment positions has only one shared question template across all 200 courses.
- The 400 final-exam questions are structurally valid and cover 50 courses per discipline, but each discipline reuses only two question patterns per course.
- Lesson section bodies normalize to only 16–25 distinct variants per section across the 200-course catalogue.

Therefore the course and final-exam material is not ready for customer release. All course locks and checkout-off flags remain in place; all final-exam questions remain inactive and unapproved. PR #36 currently has no review submissions, no review threads, no commit status checks, and is reported not mergeable. Do not merge or unlock until the content is rewritten, competently reviewed, and the authenticated learner journey is tested end to end.
