# Academy curriculum rewrite and release QA — 2 December 2026

## Work completed in this pass

- Rewrote all 200 private course records in Supabase to content version `subject-specific-rewrite-2026-12-02-v3`.
- Each course contains four lesson sections, a worked case, a written exercise and model response, a study plan, visual metadata and five knowledge-check questions.
- The lesson JSON packs were removed from the public branch head after confirming the repository is public. The full 200-course lesson content, 1,000 quiz items and answer keys remain in the private Supabase table; public GitHub retains metadata and release documentation only.
- Replaced the first 24 private course records (IDs 01–06 in each discipline) in the database. These first-24 rewritten records are currently represented in the private database, not in a new consolidated GitHub JSON pack.
- Rewrote all 1,000 course knowledge-check questions from the course lesson sections. Each question has four options, a server-side answer key and a rationale. The learner endpoint must continue to strip answer keys.
- Rewrote all 400 final-exam bank rows. There are 100 unique question records per discipline, two per course across 50 courses. All remain inactive and unapproved.
- Kept all 200 course records `draft_pending_technical_review`, `nfrc_dependent=false`, `release_locked=true`, and `checkout_enabled=false`.

## Database checks observed

- 200 course records present.
- 200 courses have four sections and five assessment questions.
- 1,000 course assessment questions have four options and valid answer indices.
- No missing course answer keys were found.
- No explicit NFRC references were found in the course teaching text fields checked.
- All 200 courses contain study-plan, worked-example and course-specific conceptual diagram metadata.
- Final-exam bank: 400 rows, 50 source courses per discipline, 100 unique question records per discipline.
- Final-exam bank enabled count: zero approved/active rows.
- Learner-state tables currently contain zero lesson sessions, assessment sessions, course completions, certificates and attempts. No synthetic learner records were created.
- Read-only privilege audit: RLS is enabled on all eight academy/private/progress tables checked. Authenticated users have no direct INSERT/UPDATE/DELETE privileges on progress, completions, attempts, certificates, lesson sessions, assessment sessions, course content or the final-exam bank; own-record SELECT remains available only on the intended learner tables.
- Static source assertions passed 17/17 checks across the deployed reader and learning engine, covering verified sign-in, owner-preview allowlist, customer lock and purchase checks, Stripe risk, 60-second study gate, four sections, randomized assessments, pass marks, server completions, certificates, 50-course final-exam gate and 24-hour retake rule.

## Learning engine source review

Deployed `academy-learning-engine` v8 was inspected read-only. The source contains:
- authenticated, non-anonymous user verification;
- course access/release checks before progress actions;
- four required sections;
- at least 60 seconds of server-tracked section activity before completion;
- server-created randomized five-question course assessments;
- 80% course pass mark;
- server-side course completion only after all four sections and a passed assessment;
- paired-course certificate issuance;
- final exam gate requiring all 50 course completions and all 50 courses released;
- final exam gate requiring at least two unique approved/active questions per course;
- 50 randomized final-exam questions, 90% pass mark, one-use sessions, and a 24-hour delay after failure;
- final certificate generation after rechecking all 50 completions.

The deployed `specialist-course-content` v15 source was inspected read-only. It requires a verified sign-in, checks the owner preview allowlist, and otherwise enforces customer release lock, individual paid entitlement and Stripe payment-risk checks. The owner preview is read-only and does not create learner progress or certificates. The live-branch owner preview page was updated at main commit `b67465d66893dc0c7b0c7dcc1a17c31d0f688dc3` to show the discipline-level reference image, course-specific conceptual diagram, three visual production briefs, worked case, model response, question answer and rationale. The commit was confirmed in GitHub; no workflow run was returned and the public page deployment could not be independently verified from this session.

## Not yet proven / release blockers

This is not a completed end-to-end learner journey test. The following have not been exercised with an authenticated test learner in a real browser:
1. customer sign-in and verified £9.99 purchase entitlement;
2. course content delivery for a released course;
3. section timer/heartbeat and 60-second server threshold;
4. randomized quiz submission, 80% pass/fail and completion persistence;
5. two-course certificate issuance and exact course titles;
6. dashboard reflection of ownership, progress and certificates;
7. final-exam 50-course gate, 90% pass, failure lockout and retry after 24 hours;
8. final discipline certificate and customer-visible download;
9. Postmark purchase confirmation delivery and duplicate protection.

No test learner credentials or session tokens were available to this review. Database state has not been fabricated to simulate learner success. The course catalogue PR remains draft and unmerged. Its branch head was reset to a sanitized tree based on current `main`; the latest comparison showed 0 commits behind and GitHub reported mergeable. No CI workflow runs were returned.

## Content quality limitation

The rewrite is a substantial subject-focused editorial draft, not a signed technical manual. It uses shared teaching patterns across related topics. The current diagram metadata renders conceptual SVG-style diagrams in the reader; it is not a substitute for individually commissioned, photorealistic 3D course illustrations. Every discipline and course still needs competent roofing review, reference verification and visual QA before approval. No external accreditation, NFRC approval or installation competence is claimed.

## Release decision

**HOLD — NOT APPROVED FOR CUSTOMER RELEASE.** Keep all course access and checkout locks in place until competent review, complete visual production, browser-based end-to-end testing and PR release checks are completed.


## Follow-up verification and fixes — 2 December 2026

- A database audit after the v3 rewrite found 1,000 course assessment items, all with four options and valid answer indices. Question stems were then prefixed with their course IDs; the resulting audit reports 1,000 distinct course-question stems.
- The final-exam bank reports 100 distinct questions in each discipline, covering all 50 source courses in that discipline. Each course has two records. All 400 remain inactive and unapproved.
- The owner-only course-content response was upgraded to v16. Only the verified, confirmed owner account receives answer keys and rationales. The ordinary customer response continues to receive question text and options only.
- The owner preview page was updated to show answer keys, rationales, worked examples, model exercise guidance and the three visual production briefs. The GitHub file is committed at `b67465d66893dc0c7b0c7dcc1a17c31d0f688dc3`, but a successful Pages deployment of this exact commit has not been independently verified.
- Static review of the learner UI found that a failed course quiz could not start a fresh session, and a failed final exam left the eligibility control disabled. The PR branch now includes a new-attempt control for course quizzes and re-enables final-exam eligibility after failure; the final-exam form is replaced on retry rather than duplicated.
- The UI changes are committed to the draft PR branch. The PR is not merged. After sanitising the branch against current `main`, GitHub reported the PR mergeable; no CI checks were returned for the inspected commit.

## Remaining release blockers — reaffirmed

- The 200 courses are still editorial drafts with shared teaching patterns. Course-specific additions and unique question stems do not replace a full technical rewrite and competent subject-matter review of every lesson and every answer.
- The 600 visual briefs are production instructions only. They are not 600 completed images, photorealistic renders or 3D models. Individually produced, technically checked visual assets still need to be created and integrated into the lessons.
- No authenticated browser-based learner has completed a real purchase-to-certificate journey. The learner-state tables remain empty; the deployed server logic has been source-reviewed, not exercised end-to-end.
- Rebase/resolve the draft PR against the current main branch, run CI and deployment checks, then perform authenticated sandbox learner testing before any approval or customer release.

**Status remains HOLD.** Do not unlock courses, activate final-exam questions, enable course checkout or merge the PR as a customer release until the above blockers are cleared.


### Additional content-depth audit

A fresh word-count check of the four lesson-section bodies found 468–1,312 words per course, averaging 661 words; 178 of 200 courses are below 700 lesson-body words. All 200 courses have exactly three visual production briefs (600 total). This is not enough to substantiate the planned approximately 30-minute specialist course. The v3 work is therefore an improved editorial draft and assessment framework, not a finished 30-minute course library. Each course still needs expanded technical teaching, examples, learner activities and discipline-specific review before approval.


## Public-repository security follow-up

The GitHub repository is public. During this review, the lesson JSON packs containing course text and answer keys were found on the public draft branch. The PR branch head has now been force-reset to a sanitised tree based on current `main`; the current branch tree and PR diff no longer include those lesson-content JSON files. The private Supabase course-content table remains the source for the secure reader.

**Important residual limitation:** old commit-SHA raw URLs were still retrievable when checked after the branch reset. A normal branch reset or file deletion does not purge GitHub's retained commit objects or cached raw content. Full purge requires GitHub Support's sensitive-data removal process and cache purge, or a separately planned repository migration. Do not assume the earlier public copies are fully erased. No customer purchase data or payment secrets were involved in those files, but lesson drafts and answer keys were exposed in the public repository history.
