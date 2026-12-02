# Course build readiness — 1 December 2026

Status: internal engineering checkpoint; not permission to publish, sell or certify.

## Current state
- 200 general roofing-industry learning courses: 50 per discipline.
- All 200 course records have four learning sections, five unique topic-specific assessment questions, a desk-based activity and references.
- The course reader retrieves content from a private service-role-only table.
- All 200 courses remain locked, checkout disabled and pending competent content review.
- The course assessment bank contains 1,000 topic-specific questions.
- The final-exam bank contains 400 draft questions: two per course, 100 per discipline. All remain inactive and unapproved.

## Platform controls
- Reader verifies authenticated identity, individual course entitlement and live Stripe payment status.
- Learners cannot directly write lesson progress, course completions, assessment attempts or certificates.
- Server-side study timing, randomized course assessment, 80% course pass, paired-course certificates, 50-question discipline exams, 90% pass and 24-hour failed-exam delay are implemented.
- Final exams recheck that all 50 courses remain approved and unlocked at start and submission.
- My Learning dashboard displays course ownership, progress, completions, attempts and certificates.

## Release blockers
1. Competent review of all 200 lessons and 1,000 course questions.
2. Competent review and approval of the 400 final-exam questions.
3. Authenticated end-to-end test using a dedicated test learner and non-live payment route.
4. Review the final certificate presentation and verification workflow.
5. Merge and publish the learner-page changes only after review and testing.

No live billing, customer access, production email or approved homepage design was changed.
