# Secure learning engine — implementation and release gates

Updated: 1 December 2026

## Course content delivery
- `specialist-course-content` now resolves all 200 course IDs from the private service-only `public.academy_course_content_private` table.
- Source content is synchronised from the private internal authoring tables by database triggers.
- The reader rejects missing records, any row flagged as externally dependent, any locked course, and any course not marked approved.
- Individual course entitlement is checked against the signed-in learner's own course-access row and a live Stripe checkout session, including payment/refund/dispute risk checks.
- Knowledge-check answer keys and explanations are not returned to the browser.

## Server-verified learning progress
- `academy-learning-engine` requires a valid signed-in user JWT.
- Learners cannot read the private course content or write progress, completions, assessments or certificates directly.
- Section activity is recorded server-side. Each section requires at least 60 seconds of accumulated server-timed study activity before it can be completed.
- A course knowledge check starts only after all four sections are complete.
- The server randomizes the five questions and their option order, grades submissions privately and requires 80% to complete a course.
- Course completion is created only by the server after verified section completion and a passing assessment.

## Certificates
- A two-course certificate is issued automatically for each consecutive pair of completed courses within the same discipline. Certificate records store both course IDs and the exact course titles.
- Certificate records include the two course IDs, exact course titles, discipline, certificate number and a verification-token hash.
- The final discipline exam requires all 50 course completions, 50 randomized questions and a 90% pass mark.
- A failed final exam sets a 24-hour retake delay. Only one active final exam session is allowed at a time.
- Final-exam question selection requires at least 100 unique approved questions, with at least two questions from each of the 50 courses, so later attempts can draw a different set.

## Current release state
- All 200 courses are non-NFRC-dependent, but all 200 remain locked, checkout disabled and pending competent content review.
- A pending-review final-exam bank has been seeded with 400 questions: 100 per discipline, two topic-specific questions tied to each of the 50 courses. All are inactive and unapproved, so final examinations remain unavailable until competent review approves the question bank.
- Each final examination selects one of the two reviewed questions from every course in that discipline, shuffles question order and option order, and requires 90%. A later attempt can draw a different question for each course.
- The engine rechecks that all 50 courses in the discipline remain approved and unlocked both when an exam starts and when it is submitted.
- No learner progress, course completions, assessment attempts or certificates have been fabricated. The tables are currently empty.
- Live course sales and customer entitlements were not changed.
- The approved homepage was not changed.

## Validation completed
- 200 private course rows are present: 50 per discipline.
- All 200 have four lesson sections, five course-assessment questions and reference material.
- All 200 are locked and pending review; none are checkout-enabled.
- Course lesson text contains only the replacement general roofing-industry learning material.
- All 200 course records now share the reader's expected structure: four sections, five unique topic-specific questions, exercise and references (1,000 course-assessment questions total).
- The My Learning page includes a secure dashboard for owned courses, verified progress, completions, assessment history and certificates.
- Direct authenticated-role write privileges are absent for lesson progress, course completions, assessment attempts and certificates.
- The deployed reader and learning engine are JWT-protected.

## Remaining before learner release
1. Competent content review of all 200 replacement courses.
2. Competently review and approve the 400 seeded final-exam questions (100 per discipline, two per course) before activating the final-exam bank.
3. Complete authenticated end-to-end testing using a dedicated test learner and a non-live test payment route, without creating live charges.
4. Connect the updated learning page to the live main branch only after review and test approval.

 
## 2 December 2026 re-audit — release HOLD

A read-only audit of the live private course-content and final-exam tables found that the earlier structural checks overstated content uniqueness and readiness. This section supersedes any earlier wording above that describes the questions as topic-specific or the course lessons as ready for a 30-minute study session.

- The 200 course records are present (50 per discipline); all 200 remain non-NFRC-dependent, locked, checkout-disabled and pending review.
- All 200 have four sections and five assessment records, but after removing the course title from each question stem, each of the five assessment positions has only one distinct stem across all 200 courses. The five questions are therefore repeated templates, not 1,000 distinct topic-specific questions.
- The 400 final-exam questions contain 100 per discipline and cover all 50 course IDs, but each discipline uses only two repeated question patterns per course (learning aim and evidence check). The question wording is not sufficiently varied for a robust 50-question final exam.
- The 200 lesson records average approximately 450 words including the exercise (range 426–569). Normalized lesson-body checks found only 16–25 distinct body variants per section across 200 courses. The material is not substantiated as a 30-minute learning experience and requires substantive course-by-course expansion.
- All 400 final-exam questions remain inactive and unapproved. No final exam can be started.
- Direct learner write privileges remain absent on the academy progress, completion, assessment and certificate tables. The reader and learning engine deployed sources match this branch's function entrypoints (reader v15, engine v8). No authenticated end-to-end learner journey has been completed.
- GitHub PR #36 has no review submissions, no inline review threads, no commit status checks, and GitHub currently reports it as not mergeable. It must not be merged until its branch conflict is resolved and the new customer journey is tested.

### Required work before release

1. Rewrite the 200 course lessons into substantive, discipline- and subject-specific learning material with realistic study duration; do not pad word counts with generic safety boilerplate.
2. Replace all 1,000 repeated-template course assessment questions with lesson-supported, subject-specific questions and defensible answer rationales.
3. Replace all 400 repeated-template final-exam questions with varied, scenario-based questions supported by the corresponding lessons; maintain at least two reviewed questions per course.
4. Run automated structural/content-quality checks, then competent roofing review of each discipline and safety/legal references.
5. Run authenticated end-to-end tests using a dedicated test learner and sandbox payment route, covering ownership, section timers, assessments, completion, paired certificates, final exam, 90% threshold, 24-hour retake lock and customer account isolation.
6. Resolve PR #36's merge conflict, rerun checks, and only then publish the learner-facing pages. Keep all live course locks and checkout disabled until the above gates pass.

No production course access, checkout, membership billing, customer entitlement, Postmark configuration or homepage changes were made during this audit.
