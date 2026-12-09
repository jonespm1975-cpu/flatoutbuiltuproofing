-- Additive Roofing Connect marketplace release. Existing enquiries, profiles,
-- payment data, and membership entitlements are not altered.
create table public.roofing_marketplace_jobs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open','closed')),
  customer_name text not null check (char_length(trim(customer_name)) between 2 and 100),
  contact_preference text not null check (contact_preference in ('email','phone','both')),
  contact_email text,
  contact_phone text,
  area text not null check (area ~ '^[A-Z]{1,2}[0-9][A-Z0-9]?$'),
  roof_system text not null check (roof_system in ('Built-up roofing','Tile & slate roofing','Metal & sheet roofing','Liquid applied roofing')),
  property_type text not null check (property_type in ('Residential','Commercial','Industrial','Other')),
  work_type text not null check (char_length(trim(work_type)) between 3 and 100),
  timescale text not null check (char_length(trim(timescale)) between 3 and 80),
  detail text not null default '' check (char_length(detail) <= 800),
  photo_paths text[] not null default '{}'::text[] check (cardinality(photo_paths) <= 4),
  direct_contact_consent boolean not null default false check (direct_contact_consent is true),
  consent_version text not null default 'roofing-marketplace-contact-v1-2026-12-09',
  consent_recorded_at timestamptz not null default now(),
  constraint roofing_marketplace_jobs_contact_check check (
    (contact_preference = 'email' and contact_email is not null and contact_phone is null) or
    (contact_preference = 'phone' and contact_email is null and contact_phone is not null) or
    (contact_preference = 'both' and contact_email is not null and contact_phone is not null)
  ),
  constraint roofing_marketplace_jobs_email_check check (
    contact_email is null or (char_length(contact_email) between 3 and 254 and contact_email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
  ),
  constraint roofing_marketplace_jobs_phone_check check (
    contact_phone is null or contact_phone ~ '^[+0-9() .-]{7,30}$'
  )
);

create index roofing_marketplace_jobs_status_created_idx
  on public.roofing_marketplace_jobs(status, created_at desc);

create table public.roofing_marketplace_workers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open','closed')),
  worker_name text not null check (char_length(trim(worker_name)) between 2 and 100),
  contact_preference text not null check (contact_preference in ('email','phone','both')),
  contact_email text,
  contact_phone text,
  area text not null check (area ~ '^[A-Z]{1,2}[0-9][A-Z0-9]?$'),
  coverage text not null check (char_length(trim(coverage)) between 2 and 120),
  speciality text not null check (speciality in ('Built-up roofing','Tile & slate','Metal & sheet','Liquid applied','Multiple systems','Apprentice / learner','Other roofing trade')),
  experience text not null check (experience in ('Learning / apprentice','Under 5 years','5–10 years','10–20 years','20+ years','Prefer not to say')),
  availability text not null check (availability in ('Immediately','Within 2 weeks','Within a month','Weekends','Flexible')),
  bio text not null default '' check (char_length(bio) <= 600),
  direct_contact_consent boolean not null default false check (direct_contact_consent is true),
  consent_version text not null default 'roofing-marketplace-worker-contact-v1-2026-12-09',
  consent_recorded_at timestamptz not null default now(),
  constraint roofing_marketplace_workers_contact_check check (
    (contact_preference = 'email' and contact_email is not null and contact_phone is null) or
    (contact_preference = 'phone' and contact_email is null and contact_phone is not null) or
    (contact_preference = 'both' and contact_email is not null and contact_phone is not null)
  ),
  constraint roofing_marketplace_workers_email_check check (
    contact_email is null or (char_length(contact_email) between 3 and 254 and contact_email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
  ),
  constraint roofing_marketplace_workers_phone_check check (
    contact_phone is null or contact_phone ~ '^[+0-9() .-]{7,30}$'
  )
);

create index roofing_marketplace_workers_status_created_idx
  on public.roofing_marketplace_workers(status, created_at desc);
create index roofing_marketplace_workers_area_idx
  on public.roofing_marketplace_workers(area, speciality);

create table public.roofing_marketplace_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event_name text not null check (event_name in (
    'job_posted','worker_posted','job_board_view','worker_board_view',
    'customer_contact_click','worker_contact_click','marketplace_filter'
  )),
  resource_type text not null check (resource_type in ('job','worker','marketplace'))
);

create index roofing_marketplace_events_created_idx
  on public.roofing_marketplace_events(created_at desc);

alter table public.roofing_marketplace_jobs enable row level security;
alter table public.roofing_marketplace_workers enable row level security;
alter table public.roofing_marketplace_events enable row level security;

-- Only signed-in, owner-approved companies and the site owner can read live listings.
-- There is deliberately no public/anonymous SELECT policy and no client INSERT policy.
revoke all on table public.roofing_marketplace_jobs from public, anon, authenticated;
revoke all on table public.roofing_marketplace_workers from public, anon, authenticated;
revoke all on table public.roofing_marketplace_events from public, anon, authenticated;
grant select, update on table public.roofing_marketplace_jobs to authenticated;
grant select, update on table public.roofing_marketplace_workers to authenticated;
grant select on table public.roofing_marketplace_events to authenticated;

create policy roofing_marketplace_jobs_approved_company_read
on public.roofing_marketplace_jobs for select to authenticated
using (
  (select auth.uid()) = '87fca075-224a-4379-bafb-3a01e41890f4'::uuid
  or (
    status = 'open'
    and exists (
      select 1 from public.roofing_partner_registrations r
      where r.user_id = (select auth.uid()) and r.approved is true
    )
  )
);

create policy roofing_marketplace_jobs_owner_update
on public.roofing_marketplace_jobs for update to authenticated
using ((select auth.uid()) = '87fca075-224a-4379-bafb-3a01e41890f4'::uuid)
with check ((select auth.uid()) = '87fca075-224a-4379-bafb-3a01e41890f4'::uuid);

create policy roofing_marketplace_workers_approved_company_read
on public.roofing_marketplace_workers for select to authenticated
using (
  (select auth.uid()) = '87fca075-224a-4379-bafb-3a01e41890f4'::uuid
  or (
    status = 'open'
    and exists (
      select 1 from public.roofing_partner_registrations r
      where r.user_id = (select auth.uid()) and r.approved is true
    )
  )
);

create policy roofing_marketplace_workers_owner_update
on public.roofing_marketplace_workers for update to authenticated
using ((select auth.uid()) = '87fca075-224a-4379-bafb-3a01e41890f4'::uuid)
with check ((select auth.uid()) = '87fca075-224a-4379-bafb-3a01e41890f4'::uuid);

create policy roofing_marketplace_events_owner_read
on public.roofing_marketplace_events for select to authenticated
using ((select auth.uid()) = '87fca075-224a-4379-bafb-3a01e41890f4'::uuid);

-- Private photo bucket. No public download and no anonymous/authenticated upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'roofing-marketplace-photos',
  'roofing-marketplace-photos',
  false,
  5242880,
  array['image/jpeg','image/png','image/webp']
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy roofing_marketplace_approved_company_read_photos
on storage.objects for select to authenticated
using (
  bucket_id = 'roofing-marketplace-photos'
  and exists (
    select 1 from public.roofing_marketplace_jobs j
    where (storage.foldername(name))[1] = j.id::text
      and (
        (select auth.uid()) = '87fca075-224a-4379-bafb-3a01e41890f4'::uuid
        or (
          j.status = 'open'
          and exists (
            select 1 from public.roofing_partner_registrations r
            where r.user_id = (select auth.uid()) and r.approved is true
          )
        )
      )
  )
);

-- Rate-limit state is private and stores only a keyed digest, never the source IP.
create table internal.roofing_marketplace_rate_limits (
  key_digest text not null check (key_digest ~ '^[0-9a-f]{64}$'),
  kind text not null check (kind in ('job','worker','event')),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 0),
  primary key (key_digest, kind)
);
alter table internal.roofing_marketplace_rate_limits enable row level security;
revoke all on table internal.roofing_marketplace_rate_limits from public, anon, authenticated;
grant usage on schema internal to service_role;
grant all on table internal.roofing_marketplace_rate_limits to service_role;

create or replace function public.roofing_marketplace_rate_limit_allow(
  p_key_digest text,
  p_kind text,
  p_max_requests integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_allowed boolean := false;
begin
  if p_key_digest !~ '^[0-9a-f]{64}$'
     or p_kind not in ('job','worker','event')
     or p_max_requests < 1 or p_max_requests > 500
     or p_window_seconds < 30 or p_window_seconds > 86400 then
    raise exception 'Invalid marketplace rate-limit parameters';
  end if;

  insert into internal.roofing_marketplace_rate_limits as current_window
    (key_digest, kind, window_started_at, request_count)
  values
    (p_key_digest, p_kind, v_now, 1)
  on conflict (key_digest, kind) do update
    set window_started_at = case
          when current_window.window_started_at <= v_now - make_interval(secs => p_window_seconds)
          then v_now else current_window.window_started_at end,
        request_count = case
          when current_window.window_started_at <= v_now - make_interval(secs => p_window_seconds)
          then 1 else current_window.request_count + 1 end
  returning current_window.request_count <= p_max_requests into v_allowed;

  return coalesce(v_allowed, false);
end;
$function$;

revoke all on function public.roofing_marketplace_rate_limit_allow(text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.roofing_marketplace_rate_limit_allow(text,text,integer,integer) to service_role;
