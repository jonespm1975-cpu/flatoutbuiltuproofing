-- PREVIEW ONLY — NOT APPLIED TO THE LIVE SUPABASE PROJECT.
-- Private, additive marketplace model. No existing academy, enquiry, membership,
-- course, Stripe, Postmark, table, policy or storage bucket is changed.
-- Customer and worker contact information never belongs in public GitHub files.

create schema if not exists private;

create table if not exists private.marketplace_requests (
  id uuid primary key default gen_random_uuid(),
  request_type text not null check (request_type in ('customer_project','company_workforce')),
  status text not null default 'pending_review'
    check (status in ('pending_review','open','paused','closed','rejected','removed')),
  roofing_discipline text,
  property_type text,
  outward_postcode_area text not null
    check (outward_postcode_area ~ '^[A-Z]{1,2}[0-9][A-Z0-9]?$'),
  description text not null check (char_length(description) between 10 and 1200),
  timescale text,
  company_name text,
  people_type text,
  headcount text,
  duration text,
  skills_required text,
  contact_email text not null,
  contact_phone text,
  allow_email_contact boolean not null default false,
  allow_phone_contact boolean not null default false,
  consent_recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (allow_phone_contact is false or contact_phone is not null),
  check (allow_email_contact or allow_phone_contact),
  check (request_type <> 'company_workforce' or company_name is not null)
);

create table if not exists private.marketplace_trade_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  display_name text not null check (char_length(display_name) between 2 and 80),
  main_trade text not null check (char_length(main_trade) between 2 and 80),
  outward_postcode_area text not null
    check (outward_postcode_area ~ '^[A-Z]{1,2}[0-9][A-Z0-9]?$'),
  availability text not null check (char_length(availability) between 2 and 80),
  experience_and_skills text not null
    check (char_length(experience_and_skills) between 10 and 1000),
  contact_email text not null,
  contact_phone text,
  allow_email_contact boolean not null default false,
  allow_phone_contact boolean not null default false,
  discoverable boolean not null default false,
  status text not null default 'pending_review'
    check (status in ('pending_review','approved','paused','rejected','removed')),
  consent_recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (allow_phone_contact is false or contact_phone is not null),
  check (allow_email_contact or allow_phone_contact)
);

create table if not exists private.marketplace_media (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references private.marketplace_requests(id) on delete cascade,
  object_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  created_at timestamptz not null default now()
);

create table if not exists private.marketplace_rate_limits (
  key_hash text primary key check (length(key_hash) = 64),
  window_started_at timestamptz not null,
  request_count integer not null default 1 check (request_count between 1 and 30)
);

create table if not exists private.marketplace_usage_events (
  id bigint generated always as identity primary key,
  event_name text not null check (event_name in (
    'marketplace_view','job_search','job_post_started','job_post_completed',
    'workforce_request_started','workforce_request_completed',
    'trade_profile_started','trade_profile_completed','contact_route_opened'
  )),
  section text check (section is null or section in ('jobs','customer','labour','worker','directory')),
  source_category text check (source_category is null or source_category in ('Search','Social','Referral','Direct','Unknown')),
  occurred_at timestamptz not null default now()
);

create index if not exists marketplace_requests_area_status_idx
  on private.marketplace_requests (outward_postcode_area, status, created_at desc);
create index if not exists marketplace_requests_type_created_idx
  on private.marketplace_requests (request_type, created_at desc);
create index if not exists marketplace_trade_profiles_discovery_idx
  on private.marketplace_trade_profiles (status, discoverable, outward_postcode_area, availability);
create index if not exists marketplace_media_request_idx
  on private.marketplace_media (request_id);
create index if not exists marketplace_usage_events_time_idx
  on private.marketplace_usage_events (occurred_at desc, event_name);

alter table private.marketplace_requests enable row level security;
alter table private.marketplace_trade_profiles enable row level security;
alter table private.marketplace_media enable row level security;
alter table private.marketplace_rate_limits enable row level security;
alter table private.marketplace_usage_events enable row level security;

-- Deny direct browser access. Edge Functions use the service_role key server-side only.
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;
revoke all on all tables in schema private from public, anon, authenticated;
grant all on private.marketplace_requests, private.marketplace_trade_profiles,
  private.marketplace_media, private.marketplace_rate_limits,
  private.marketplace_usage_events to service_role;

-- Private photo bucket. No public read/list policy is created.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('marketplace-photos','marketplace-photos',false,5242880,
  array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- Signed upload / short-lived view URL issuance is deliberately not enabled in this draft.
-- Browser roles have no Storage object policies for marketplace-photos.

-- Public-schema RPC name is required for the Supabase REST endpoint, but execute
-- permission is revoked from all browser roles. Only service_role may use it.
create or replace function public.marketplace_consume_rate_limit(
  p_key_hash text, p_limit integer default 5, p_window_seconds integer default 600
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'not authorised';
  end if;
  if p_key_hash is null or length(p_key_hash) <> 64
     or p_limit < 1 or p_limit > 30
     or p_window_seconds < 30 or p_window_seconds > 3600 then
    raise exception 'invalid rate limit arguments';
  end if;
  insert into private.marketplace_rate_limits(key_hash, window_started_at, request_count)
  values (p_key_hash, now(), 1)
  on conflict (key_hash) do update
    set request_count = case
      when private.marketplace_rate_limits.window_started_at <
        now() - make_interval(secs => p_window_seconds) then 1
      else private.marketplace_rate_limits.request_count + 1
    end,
    window_started_at = case
      when private.marketplace_rate_limits.window_started_at <
        now() - make_interval(secs => p_window_seconds) then now()
      else private.marketplace_rate_limits.window_started_at
    end
  returning request_count into v_count;
  return v_count <= p_limit;
end;
$$;
revoke all on function public.marketplace_consume_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.marketplace_consume_rate_limit(text, integer, integer)
  to service_role;

-- This file is a proposed schema only. It must be tested in an isolated environment
-- and reviewed before any production migration or Edge Function deployment.


-- Narrow server-side write functions let the Edge Function use the public REST API
-- without exposing the private schema or granting browser roles table access.
create or replace function public.marketplace_create_request(p_request jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'not authorised';
  end if;
  insert into private.marketplace_requests (
    request_type, roofing_discipline, property_type, outward_postcode_area,
    description, timescale, company_name, people_type, headcount, duration,
    skills_required, contact_email, contact_phone, allow_email_contact,
    allow_phone_contact
  ) values (
    p_request->>'request_type',
    nullif(p_request->>'roofing_discipline',''),
    nullif(p_request->>'property_type',''),
    upper(p_request->>'outward_postcode_area'),
    p_request->>'description',
    nullif(p_request->>'timescale',''),
    nullif(p_request->>'company_name',''),
    nullif(p_request->>'people_type',''),
    nullif(p_request->>'headcount',''),
    nullif(p_request->>'duration',''),
    nullif(p_request->>'skills_required',''),
    lower(p_request->>'contact_email'),
    nullif(p_request->>'contact_phone',''),
    coalesce((p_request->>'allow_email_contact')::boolean,false),
    coalesce((p_request->>'allow_phone_contact')::boolean,false)
  )
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.marketplace_create_trade_profile(p_profile jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'not authorised';
  end if;
  insert into private.marketplace_trade_profiles (
    display_name, main_trade, outward_postcode_area, availability,
    experience_and_skills, contact_email, contact_phone,
    allow_email_contact, allow_phone_contact, discoverable, status
  ) values (
    p_profile->>'display_name',
    p_profile->>'main_trade',
    upper(p_profile->>'outward_postcode_area'),
    p_profile->>'availability',
    p_profile->>'experience_and_skills',
    lower(p_profile->>'contact_email'),
    nullif(p_profile->>'contact_phone',''),
    coalesce((p_profile->>'allow_email_contact')::boolean,false),
    coalesce((p_profile->>'allow_phone_contact')::boolean,false),
    coalesce((p_profile->>'discoverable')::boolean,false),
    'pending_review'
  )
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.marketplace_record_usage(
  p_event_name text, p_section text default null, p_source_category text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'not authorised';
  end if;
  insert into private.marketplace_usage_events(event_name, section, source_category)
  values (p_event_name, p_section, p_source_category);
end;
$$;

revoke all on function public.marketplace_create_request(jsonb) from public, anon, authenticated;
revoke all on function public.marketplace_create_trade_profile(jsonb) from public, anon, authenticated;
revoke all on function public.marketplace_record_usage(text, text, text) from public, anon, authenticated;
grant execute on function public.marketplace_create_request(jsonb) to service_role;
grant execute on function public.marketplace_create_trade_profile(jsonb) to service_role;
grant execute on function public.marketplace_record_usage(text, text, text) to service_role;
