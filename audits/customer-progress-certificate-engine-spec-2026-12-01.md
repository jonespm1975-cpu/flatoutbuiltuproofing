# Customer learning records and certificate engine

Updated: 1 December 2026
Status: backend deployed; learner-page changes are in draft PR #36.

## Data and privacy
- Learners can read only their own progress, completion, assessment-attempt and certificate records.
- Direct learner INSERT/UPDATE/DELETE access is revoked for those records.
- Private course content, section timers, exam sessions, correct answers and final-exam question bank are service-role only.
- The server obtains the learner identity from a verified Supabase JWT and checks individual course purchase before serving a lesson or accepting progress.

## Verified course completion
1. Learner opens an owned, approved course.
2. The server records the start of each lesson section.
3. Each section needs at least 60 seconds of server-timed study activity before it can be completed.
4. The learner must complete all four sections.
5. The server starts a randomized five-question knowledge check.
6. The server grades the answers; 80% is required.
7. Only the server can create the course completion record.

## Paired certificates
- For each discipline, every consecutive pair of completed courses triggers one `two_course` certificate.
- The certificate stores the two course IDs, exact course titles, discipline, unique certificate number and verification-token hash.
- A course completion is not itself a regulated qualification or licence.

## Final discipline certificate
- Each discipline has its own final exam.
- All 50 courses in that discipline must be completed and currently approved/unlocked.
- The exam contains 50 questions, one randomly selected from each course, with question and option order shuffled.
- 90% is required to pass.
- A failed attempt creates a 24-hour server-side retake lock.
- A passed discipline cannot be re-attempted; the final certificate lists all 50 course IDs and titles.

## Learner dashboard
The My Learning page displays owned courses, verified section progress, course completions, assessment history and certificates. Membership remains separate from one-off course ownership.

## Current limits
All 200 courses are locked pending competent review. The 400 final-exam questions are seeded but inactive and unapproved. No learner progress, completion or certificate records have been fabricated. End-to-end testing requires an approved course and a dedicated non-live test learner.
