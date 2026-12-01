# Automatic certificate issuing — implementation specification

## Learner-facing awards

1. **Two-course completion certificate** — issue one certificate for each consecutive pair of distinct specialist courses the learner has completed and passed. Each certificate must list both exact course titles, both individual completion dates, the learner's account display name, issue date, unique certificate number, and a verification URL/QR code.
2. **Full Training Achievement certificate** — issue once, separately, after the learner has completed and passed all 50 required specialist courses. The certificate should list the full programme (or link to a verifiable course schedule) and carry its own unique certificate number.
3. Do not issue duplicates. If a learner later completes another pair, issue the next pair certificate without changing earlier certificates.
4. Certificates are training-completion records only. They must not claim Ofqual, NFRC, awarding-body accreditation, a regulated qualification, a licence, or proof of practical competence.

## Trusted completion trigger

- A lesson typed into a learner progress box is self-reported and is not evidence for certificate eligibility.
- A course counts only after the server has recorded successful completion of every required lesson/module and a passing result for its final assessment.
- The assessment record must be written by trusted server-side code after checking the authenticated learner, course ownership, assessment version, answer/score rules, and pass threshold. Never accept a client-supplied `passed=true`, score, completion date, or course title as authoritative.
- The server-side issuer must be idempotent and transactional: concurrent completion events must not create duplicate awards or split/overlap course pairs.
- Pair courses in a stable order by authoritative course-completion timestamp, then course ID as a deterministic tie-breaker. Persist the exact course IDs, title snapshots, and completion timestamps on each issued certificate so later catalogue edits do not rewrite historic awards.
- The 50-course award is independent of the pair awards and is issued once all 50 distinct required course IDs have verified passes.

## Data and delivery requirements

- Store certificate metadata and the exact course list in server-managed tables. Learners may read only their own records; clients must not insert, update, or delete certificate records.
- Use a unique, unguessable certificate reference and a public verification endpoint that reveals only the minimum certificate facts needed to verify authenticity.
- Render the approved black/gold Flat Out certificate artwork using the actual learner name, course titles, dates, certificate number, and authorised business signatory. Do not use the sample “George” signature.
- Make issued certificates downloadable from **My Roofing Library** and optionally send a Postmark notification after successful issue. Email failure must not undo the certificate.
- Keep an audit trail for issue, revocation/correction, and verification events. Never silently overwrite an issued certificate.

## Current blockers / release gates

- The live Supabase schema currently has purchase access tables, but no authoritative course-assessment/completion tables were found in the inspected public schema. The draft library's manual lesson tracker is therefore not eligible to trigger awards.
- The current draft `course_certificates` table is one-course-per-row and is not sufficient for the requested two-course certificate or 50-course award.
- Before activation, implement and test the real lesson completion and final-assessment workflow, define the exact 50 required course IDs, create server-only certificate issuing and verification, add a real certificate PDF renderer, and test idempotency/concurrency and access isolation.
- Do not apply migrations, deploy functions, send emails, change Stripe, or publish this feature as part of this draft specification.
