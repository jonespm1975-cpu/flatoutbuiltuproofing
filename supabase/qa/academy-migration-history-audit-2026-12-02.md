# Academy migration history audit — 2 December 2026

## Decision

The consolidated file `20261201235900_secure_academy_progress_certificates.sql` was removed from this branch because it contained malformed SQL and repeated DDL after its transaction commit. It must not be executed.

The hosted Supabase project already records the academy schema changes as a sequence of individually applied migrations. Re-running a reconstructed all-in-one migration would duplicate operations and risk altering existing course data. The deployed Edge Functions and live schema remain the source of truth for the current release candidate.

## Verified hosted migration history

The following academy-related migrations are present in the Supabase migration history:

- `20261201215135_academy_learning_progress_certificates_and_private_content`
- `20261201215303_seed_built_up_roofing_50_course_draft_content`
- `20261201215452_archive_original_24_and_store_replacement_24_courses`
- `20261201231549_secure_academy_progress_and_certificate_engine`
- `20261201231607_lock_replacement_course_release_and_prepare_progress`
- `20261201231638_add_discipline_final_exam_question_bank`
- `20261201232008_expose_private_academy_data_via_service_only_public_tables`
- `20261201232051_normalize_course_versions_and_certificate_idempotency`
- `20261201232114_remove_retired_trade_body_disclaimer_from_replacement_lessons`
- `20261201232246_normalize_first_24_course_reader_and_assessment_content`
- `20261201232435_store_course_titles_on_academy_certificates`
- `20261201232714_make_all_course_knowledge_checks_topic_specific`
- `20261201232724_seed_pending_discipline_exam_question_pools`
- `20261201232851_enforce_academy_release_and_exam_bank_guards`

## Live schema check

The hosted database confirms that these tables exist:

- `public.academy_course_content_private`
- `public.academy_lesson_sessions`
- `public.academy_assessment_sessions`
- `public.academy_final_exam_question_bank_private`

Both authoring source tables also exist:
- `internal.specialist_course_replacement_content`
- `internal.specialist_course_draft_content`

## Release safety check

A live read-only query confirmed 50 courses in each of the four disciplines. All 200 are release-locked, checkout-disabled and marked as not dependent on external trade-body approval.

No production migration was run during this audit. No course content was unlocked, no checkout was enabled, and no learner progress or certificate data was created.

## Remaining validation

Before merge or publication, separately verify:
1. The repository contains the intended source migration files or a documented export of the applied migration history.
2. The Edge Function versions in the release branch match the deployed versions.
3. The frontend and server contracts pass automated and authenticated test-learner checks.
4. The final-exam question bank receives competent review before any final exam can be enabled.

This audit is a record of the current state, not an approval to release courses.
