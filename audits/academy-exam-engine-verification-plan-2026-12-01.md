# Academy learning and final-exam engine — verification plan

Updated: 2 December 2026
Branch: `release/200-course-catalogue`

## Deployed services
- `specialist-course-content` v14: JWT-protected, private database-backed course reader with individual purchase and live payment-risk checks.
- `academy-learning-engine` v8: JWT-protected server-side progress, assessment, completion and certificate engine.
- The branch engine source matches the deployed v8 `index.ts` byte-for-byte.

## Course progress and assessment
- Learner identity comes from the verified Supabase JWT, not request-supplied user IDs.
- Private course content, lesson sessions, assessment sessions and answer keys are service-role only.
- Each of four lesson sections requires at least 60 seconds of server-timed study activity before completion.
- The course knowledge check starts only after all four sections are complete.
- Five questions and answer options are randomized server-side; grading is server-side and 80% is required.
- Course completion is written only after all four sections are complete and the assessment passes.
- A certificate is issued automatically for each consecutive pair of completed courses within a discipline, with both exact course titles recorded.

## Final discipline exam
- Requires all 50 courses in the discipline to be completed and currently approved/unlocked.
- Selects one reviewed question from each of the 50 courses, then randomizes question and option order.
- 50 questions; 90% pass mark.
- Failed attempt imposes a server-enforced 24-hour delay.
- One active attempt at a time; passed disciplines cannot be re-attempted.
- Final certificate records all 50 course IDs and titles.

## Question-bank status
400 questions are seeded but remain inactive and unapproved: 100 per discipline, two per course. The final exam stays unavailable until a competent reviewer approves the bank.

## Verification limits
Database structure, locks, content counts and learner write restrictions have been checked. No real learner journey has been completed because every course remains locked and there are no learner completion records. End-to-end testing must use a dedicated test learner and non-live payment route before release.
