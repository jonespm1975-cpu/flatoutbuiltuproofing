-- PREVIEW ONLY — NOT APPLIED TO THE LIVE SUPABASE PROJECT.
-- Proposed isolated marketplace data model. Review with owner before any deployment.
-- All tables are in the non-exposed private schema. No anon/authenticated policies or grants.
create schema if not exists private;

create table if not exists private.marketplace_requests (
  id uuid primary key default gen_random_uuid(),
  request_type text not null check (request_type in ('customer_project','company_workforce')),
  status text not null default 'new' check (status in ('new','reviewed','open','paused','closed','removed')),
  roofing_discipline text,
  property_type text,
  outward_postcode_area text not null check (char_length(outward_postcode_area) between 2 and 8),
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
  updated_at timestamptz not null default now()
);

create table if not exists private.marketplace_trade_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  display_name text not null check (char_length(display_name) between 2 and 80),
  main_trade text not null,
  outward_postcode_area text not null check (char_length(outward_postcode_area) between 2 and 8),
  availability text not null,
  experience_and_skills text not null check (char_length(experience_and_skills) between 10 and 1000),
  contact_email text not null,
  contact_phone text,
  allow_email_contact boolean not null default false,
  allow_phone_contact boolean not null default false,
  discoverable boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','paused','rejected')),
  consent_recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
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
  key_hash text primary key,
  window_started_at timestamptz not null,
  request_count integer not null default 1 check (request_count between 1 and 30)
);

create index if not exists marketplace_requests_area_status_idx
  on private.marketplace_requests (outward_postcode_area, status, created_at desc);
create index if not exists marketplace_requests_type_created_idx
  on private.marketplace_requests (request_type, created_at desc);
create index if not exists marketplace_trade_profiles_discovery_idx
  on private.marketplace_trade_profiles (status, discoverable, outward_postcode_area, availability);
create index if not exists marketplace_media_request_idx
  on private.marketplace_media (request_id);

alter table private.marketplace_requests enable row level security;
alter table private.marketplace_trade_profiles enable row level security;
alter table private.marketplace_media enable row level security;
alter table private.marketplace_rate_limits enable row level security;

-- Explicitly deny browser roles. Server-side intake and owner-only tools use service_role.
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;
revoke all on all tables in schema private from public, anon, authenticated;
grant all on private.marketplace_requests, private.marketplace_trade_profiles,
  private.marketplace_media, private.marketplace_rate_limits to service_role;

-- Private photo bucket; existing buckets are not changed.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('marketplace-photos','marketplace-photos',false,5242880,
  array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- No Storage object policies are added: browser users cannot list or read these objects.
-- Signed, short-lived uploads/downloads must be issued by the server after consent and validation.
