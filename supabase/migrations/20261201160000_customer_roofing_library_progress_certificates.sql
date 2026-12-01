-- Customer-owned course library progress and certificate records.
-- Progress is a learner-facing tracker; it is not proof of competence or a qualification.
create table if not exists public.course_lesson_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id text not null check (char_length(course_id) between 1 and 80),
  lesson_key text not null check (char_length(lesson_key) between 1 and 100),
  lesson_title text not null check (char_length(lesson_title) between 1 and 180),
  completed_at timestamptz not null default now(),
  primary key (user_id, course_id, lesson_key),
  constraint course_lesson_progress_live_purchase_fk
    foreign key (user_id, course_id) references public.course_access(user_id, course_id)
    on delete cascade
);
alter table public.course_lesson_progress enable row level security;
drop policy if exists "Learners read their own course progress" on public.course_lesson_progress;
create policy "Learners read their own course progress"
  on public.course_lesson_progress for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "Learners record their own course progress" on public.course_lesson_progress;
create policy "Learners record their own course progress"
  on public.course_lesson_progress for insert to authenticated
  with check (
    auth.uid() = user_id and exists (
      select 1 from public.course_access ca
      where ca.user_id = auth.uid()
        and ca.course_id = course_lesson_progress.course_id
        and left(ca.stripe_checkout_session_id, 8) = 'cs_live_'
    )
  );
drop policy if exists "Learners update their own course progress" on public.course_lesson_progress;
create policy "Learners update their own course progress"
  on public.course_lesson_progress for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id and exists (
      select 1 from public.course_access ca
      where ca.user_id = auth.uid()
        and ca.course_id = course_lesson_progress.course_id
        and left(ca.stripe_checkout_session_id, 8) = 'cs_live_'
    )
  );
drop policy if exists "Learners remove their own course progress" on public.course_lesson_progress;
create policy "Learners remove their own course progress"
  on public.course_lesson_progress for delete to authenticated
  using (auth.uid() = user_id);

create table if not exists public.course_certificates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id text not null check (char_length(course_id) between 1 and 80),
  certificate_code text not null unique check (char_length(certificate_code) between 8 and 80),
  issued_at timestamptz not null default now(),
  assessment_score integer check (assessment_score between 0 and 100),
  unique (user_id, course_id)
);
alter table public.course_certificates enable row level security;
drop policy if exists "Learners read their own certificates" on public.course_certificates;
create policy "Learners read their own certificates"
  on public.course_certificates for select to authenticated
  using (auth.uid() = user_id);
revoke all on public.course_certificates from anon, authenticated;
grant select on public.course_certificates to authenticated;
revoke all on public.course_lesson_progress from anon;
grant select, insert, update, delete on public.course_lesson_progress to authenticated;
comment on table public.course_lesson_progress is 'Learner self-tracked lesson completion for courses they own; not an assessed qualification record.';
comment on table public.course_certificates is 'Server-issued course completion certificates. Only trusted server-side service role should issue records.';
