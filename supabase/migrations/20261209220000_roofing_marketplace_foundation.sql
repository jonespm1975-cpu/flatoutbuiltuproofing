-- Marketplace-only data model. This migration is staged in GitHub only; it has NOT been applied to Supabase.
create extension if not exists pgcrypto;

create table if not exists public.roofing_marketplace_listings (
  id uuid primary key default gen_random_uuid(),
  listing_type text not null check (listing_type in ('project','vacancy','tradesperson')),
  headline text not null check (char_length(headline) between 5 and 120),
  category text not null check (char_length(category) between 2 and 80),
  area text not null check (char_length(area) between 2 and 100),
  description text not null check (char_length(description) between 10 and 3000),
  timescale text,
  availability text,
  skills text[] not null default '{}',
  contact_name text not null check (char_length(contact_name) between 2 and 100),
  contact_email text not null check (char_length(contact_email) between 5 and 254),
  company_name text,
  photo_paths text[] not null default '{}',
  consent_to_contact boolean not null default false check (consent_to_contact),
  consent_to_publish boolean not null default false check (consent_to_publish),
  status text not null default 'pending' check (status in ('pending','approved','rejected','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '60 days')
);

-- Private contact data becomes nullable only so it can be erased after the approved retention window.
alter table public.roofing_marketplace_listings
  add column if not exists retention_started_at timestamptz,
  add column if not exists private_data_purged_at timestamptz;
alter table public.roofing_marketplace_listings
  alter column contact_name drop not null,
  alter column contact_email drop not null;

-- Return only records whose seven-day private-data retention window has elapsed.
-- Invoker-only and executable solely by the server-side service role.
create index if not exists roofing_marketplace_retention_due
  on public.roofing_marketplace_listings ((coalesce(retention_started_at, expires_at)))
  where private_data_purged_at is null;

create or replace function public.marketplace_retention_candidates(
  p_cutoff timestamptz,
  p_limit integer default 500
) returns table (
  id uuid,
  photo_paths text[],
  retention_started_at timestamptz,
  expires_at timestamptz
)
language sql
security invoker
set search_path = ''
as $retention$
  select listing.id, listing.photo_paths, listing.retention_started_at, listing.expires_at
  from public.roofing_marketplace_listings as listing
  where listing.private_data_purged_at is null
    and p_cutoff is not null
    and coalesce(listing.retention_started_at, listing.expires_at) <= p_cutoff
  order by coalesce(listing.retention_started_at, listing.expires_at) asc, listing.id asc
  limit least(greatest(coalesce(p_limit, 500), 1), 500);
$retention$;
revoke all on function public.marketplace_retention_candidates(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.marketplace_retention_candidates(timestamptz, integer) to service_role;



create index if not exists roofing_marketplace_public_lookup
  on public.roofing_marketplace_listings (listing_type, status, created_at desc);
create index if not exists roofing_marketplace_expiry
  on public.roofing_marketplace_listings (expires_at);

create table if not exists public.roofing_marketplace_contacts (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.roofing_marketplace_listings(id) on delete cascade,
  sender_name text not null check (char_length(sender_name) between 2 and 100),
  sender_email text not null check (char_length(sender_email) between 5 and 254),
  message text not null check (char_length(message) between 10 and 3000),
  delivery_status text not null default 'pending' check (delivery_status in ('pending','sent','failed')),
  created_at timestamptz not null default now()
);

create index if not exists roofing_marketplace_contacts_listing
  on public.roofing_marketplace_contacts (listing_id, created_at desc);

alter table public.roofing_marketplace_listings enable row level security;
alter table public.roofing_marketplace_contacts enable row level security;
revoke all on public.roofing_marketplace_listings from anon, authenticated, public;
revoke all on public.roofing_marketplace_contacts from anon, authenticated, public;
grant select, insert, update, delete on public.roofing_marketplace_listings to service_role;
grant select, insert, update, delete on public.roofing_marketplace_contacts to service_role;

-- Private rate-limit state. Only the Edge Function's service-role client can use it.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

create table if not exists private.roofing_marketplace_rate_limits (
  bucket_key text primary key,
  window_started_at timestamptz not null,
  hit_count integer not null check (hit_count >= 0)
);
revoke all on private.roofing_marketplace_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on private.roofing_marketplace_rate_limits to service_role;

-- Remove hashed client-IP rate-limit fingerprints older than 24 hours.
create index if not exists roofing_marketplace_rate_limits_expiry
  on private.roofing_marketplace_rate_limits (window_started_at);

create or replace function public.marketplace_prune_rate_limits(p_before timestamptz)
returns integer
language plpgsql
security invoker
set search_path = ''
as $cleanup$
declare
  removed integer := 0;
begin
  if p_before is null then
    return 0;
  end if;
  delete from private.roofing_marketplace_rate_limits
    where window_started_at < p_before;
  get diagnostics removed = row_count;
  return removed;
end;
$cleanup$;
revoke all on function public.marketplace_prune_rate_limits(timestamptz) from public, anon, authenticated;
grant execute on function public.marketplace_prune_rate_limits(timestamptz) to service_role;


-- Invoker function: callable only by service_role; it does not bypass RLS.
create or replace function public.marketplace_allow_request(
  p_bucket_key text,
  p_limit integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_hits integer;
begin
  if p_bucket_key is null or char_length(p_bucket_key) < 32 or char_length(p_bucket_key) > 128
     or p_limit < 1 or p_limit > 1000 or p_window_seconds < 1 or p_window_seconds > 86400 then
    return false;
  end if;

  insert into private.roofing_marketplace_rate_limits(bucket_key, window_started_at, hit_count)
  values (p_bucket_key, now(), 1)
  on conflict (bucket_key) do update
    set window_started_at = case
          when private.roofing_marketplace_rate_limits.window_started_at
               < now() - make_interval(secs => p_window_seconds)
          then now()
          else private.roofing_marketplace_rate_limits.window_started_at
        end,
        hit_count = case
          when private.roofing_marketplace_rate_limits.window_started_at
               < now() - make_interval(secs => p_window_seconds)
          then 1
          else private.roofing_marketplace_rate_limits.hit_count + 1
        end
  returning hit_count into v_hits;

  return v_hits <= p_limit;
end;
$$;

revoke all on function public.marketplace_allow_request(text, integer, integer) from public, anon, authenticated;
grant execute on function public.marketplace_allow_request(text, integer, integer) to service_role;

-- Private image bucket. Public listings receive short-lived signed URLs from the Edge Function.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('roofing-marketplace-private', 'roofing-marketplace-private', false, 4194304,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;


create table if not exists public.roofing_marketplace_moderation_audit (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.roofing_marketplace_listings(id) on delete cascade,
  actor_user_id uuid not null,
  previous_status text not null,
  new_status text not null check (new_status in ('approved','rejected','closed')),
  created_at timestamptz not null default now()
);
create index if not exists roofing_marketplace_moderation_audit_listing
  on public.roofing_marketplace_moderation_audit (listing_id, created_at desc);
alter table public.roofing_marketplace_moderation_audit enable row level security;
revoke all on public.roofing_marketplace_moderation_audit from anon, authenticated, public;
grant select, insert on public.roofing_marketplace_moderation_audit to service_role;

-- Atomic status change + audit insert; invoker, callable only by service_role.
create or replace function public.marketplace_review_listing(
  p_listing_id uuid,
  p_new_status text,
  p_actor_user_id uuid
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_previous_status text;
begin
  if p_new_status not in ('approved','rejected','closed') or p_actor_user_id is null then
    return false;
  end if;
  select status into v_previous_status
    from public.roofing_marketplace_listings
    where id = p_listing_id
    for update;
  if v_previous_status is null then
    return false;
  end if;
  if not (
    (v_previous_status = 'pending' and p_new_status in ('approved','rejected'))
    or (v_previous_status = 'approved' and p_new_status = 'closed')
  ) then
    return false;
  end if;
  update public.roofing_marketplace_listings
    set status = p_new_status,
        retention_started_at = case
          when p_new_status in ('rejected','closed') then coalesce(retention_started_at, now())
          else retention_started_at
        end,
        updated_at = now()
    where id = p_listing_id;
  insert into public.roofing_marketplace_moderation_audit
    (listing_id, actor_user_id, previous_status, new_status)
    values (p_listing_id, p_actor_user_id, v_previous_status, p_new_status);
  return true;
end;
$$;
revoke all on function public.marketplace_review_listing(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.marketplace_review_listing(uuid, text, uuid) to service_role;
