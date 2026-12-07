create extension if not exists pgcrypto;
create schema auth;
create schema internal;

create table auth.users(
  id uuid primary key,
  email text not null
);
insert into auth.users(id,email)
values ('11111111-1111-4111-8111-111111111111','flatoutbuiltuproofing@gmail.com');

create table public.purchase_confirmations(
  stripe_checkout_session_id text primary key,
  user_id uuid not null,
  course_id text not null,
  paid_amount_pence integer not null,
  currency text not null,
  consent_recorded_at timestamptz not null,
  confirmed_at timestamptz not null default now(),
  terms_version text not null,
  confirmation_email_status text not null default 'pending',
  confirmation_email_sent_at timestamptz,
  confirmation_email_error text
);

create table internal.future_contract_confirmation_jobs(
  stripe_checkout_session_id text primary key references public.purchase_confirmations(stripe_checkout_session_id),
  status text not null default 'pending',
  attempts smallint not null default 0,
  lease_token uuid,
  lease_until timestamptz,
  provider_message_id text,
  provider_name text,
  recipient_email text,
  last_error text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  accepted_at timestamptz,
  delivered_at timestamptz
);

create table internal.live_purchase_email_outbox(
  stripe_checkout_session_id text primary key references public.purchase_confirmations(stripe_checkout_session_id),
  status text not null default 'pending',
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function internal.is_specialist_confirmation_course(p_course_id text,p_terms_version text)
returns boolean language sql immutable set search_path to ''
as $function$ select false $function$;

create or replace function internal.enqueue_future_contract_confirmation()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
 if left(new.stripe_checkout_session_id,8)='cs_live_'
    and new.course_id='beginner-training-course'
    and new.terms_version='2026-11-21-course-v1'
    and new.paid_amount_pence=999
    and lower(new.currency)='gbp'
    and new.consent_recorded_at is not null
    and new.confirmation_email_status='pending'
 then
   insert into internal.future_contract_confirmation_jobs(stripe_checkout_session_id)
   values(new.stripe_checkout_session_id) on conflict do nothing;
 end if;
 return new;
end
$function$;

create or replace function internal.enqueue_live_purchase_confirmation_email()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
 if new.stripe_checkout_session_id like 'cs_live_%'
    and new.confirmation_email_status='pending'
    and not internal.is_specialist_confirmation_course(new.course_id,new.terms_version)
 then
   insert into internal.live_purchase_email_outbox(stripe_checkout_session_id,status,attempts,next_attempt_at)
   values(new.stripe_checkout_session_id,'pending',0,now())
   on conflict (stripe_checkout_session_id) do nothing;
 end if;
 return new;
end
$function$;

create trigger trg_enqueue_future_contract_confirmation
after insert on public.purchase_confirmations
for each row execute function internal.enqueue_future_contract_confirmation();

create trigger enqueue_live_purchase_confirmation_email_on_receipt
after insert or update on public.purchase_confirmations
for each row execute function internal.enqueue_live_purchase_confirmation_email();

create or replace function public.claim_future_contract_confirmations(p_limit integer default 1)
returns table(
  session_id text,claim_token uuid,recipient_email text,course_id text,
  paid_amount_pence integer,currency text,terms_version text,
  consent_recorded_at timestamptz,confirmed_at timestamptz
)
language plpgsql security definer set search_path to ''
as $function$
begin
 return query
 with candidates as (
  select q.stripe_checkout_session_id
  from internal.future_contract_confirmation_jobs q
  join public.purchase_confirmations c on c.stripe_checkout_session_id=q.stripe_checkout_session_id
  join auth.users u on u.id=c.user_id
  where q.status='pending' and q.attempts=0
    and left(q.stripe_checkout_session_id,8)='cs_live_'
    and c.confirmation_email_status='pending'
    and c.terms_version='2026-11-21-course-v1'
    and c.course_id='beginner-training-course'
    and c.paid_amount_pence=999 and lower(c.currency)='gbp'
    and c.consent_recorded_at is not null
    and u.email is not null and length(btrim(u.email))>3
    and not exists(
      select 1 from internal.live_purchase_email_outbox prior
      where prior.stripe_checkout_session_id=q.stripe_checkout_session_id
        and prior.status in ('accepted','delivered')
    )
  order by q.created_at
  for update of q skip locked
  limit least(greatest(coalesce(p_limit,0),0),3)
 ), claims as (
  update internal.future_contract_confirmation_jobs q
  set status='leased',attempts=1,lease_token=gen_random_uuid(),
      lease_until=clock_timestamp()+interval '5 minutes',
      updated_at=clock_timestamp(),recipient_email=u.email
  from candidates candidate
  join public.purchase_confirmations c on c.stripe_checkout_session_id=candidate.stripe_checkout_session_id
  join auth.users u on u.id=c.user_id
  where q.stripe_checkout_session_id=candidate.stripe_checkout_session_id
  returning q.stripe_checkout_session_id,q.lease_token
 )
 select claims.stripe_checkout_session_id,claims.lease_token,
        u.email::text,c.course_id,c.paid_amount_pence,c.currency,c.terms_version,
        c.consent_recorded_at,c.confirmed_at
 from claims
 join public.purchase_confirmations c on c.stripe_checkout_session_id=claims.stripe_checkout_session_id
 join auth.users u on u.id=c.user_id;
end
$function$;
