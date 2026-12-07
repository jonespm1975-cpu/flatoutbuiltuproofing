-- Stage a new Learning Pass contract version with explicit digital-supply consent.
-- It is intentionally unapproved (approved_at NULL); checkout must remain disabled
-- until the owner reviews and approves this exact text.
insert into internal.membership_contract_versions(version,terms_text,approved_at)
values ('membership-2026-12-07-v2', $terms$Immediate digital supply and cancellation acknowledgement: The Learning Pass supplies digital content. Before checkout, you must separately request immediate supply and acknowledge that, once supply begins, you lose the statutory 14-day right to cancel this digital-content contract under regulation 37 of the Consumer Contracts Regulations 2013. These are separate, unticked choices at checkout. If you do not agree to both, do not complete the membership checkout; contact us to discuss whether delayed supply can be arranged. This statutory acknowledgement does not remove our separate contractual promise to refund the initial £5 if you give notice within 14 days, even if immediate supply has begun or you have used the membership. Your rights concerning faulty or misdescribed content remain unaffected.

Learning Pass — £5 per month, billed immediately and automatically every month until cancelled. UK consumers only. Seller: Paul Jones trading as Flat Out Built-Up Roofing, 52 Bedhampton Way, Leigh Park, Havant, Hampshire, PO9 2DP, United Kingdom. Contact: flatoutbuiltuproofing@gmail.com. Stripe processes payment. No VAT is added while the seller is not VAT registered. The presently verified membership entitlement is the signed-in Voice Learning App for built-up felt roofing. Free resources remain free. Separately purchased courses remain separate; the 24 specialist courses are not included or offered until independently released. Internet, a compatible browser and JavaScript are required; voice features depend on browser/device permissions. Educational content is not a competence certificate. Cancel future renewals through My Learning or email the business; access continues until the end of the paid period. You may request a full refund of your initial £5 within the 14-day cancellation period beginning the day after entering the contract, even if you requested immediate access or used the service. On processing that cooling-off cancellation, membership ends and the initial payment is refunded via the original method within 14 days of notice, without charge. Statutory cancellation, refund and faulty-content rights are not affected. To request cancellation or refund, email the business with account email, subscription reference if known, and a clear request; never send card details. Separately purchased course access is not affected.$terms$, null)
on conflict (version) do nothing;

create or replace function public.apply_membership_event_and_confirmation(
  p_payload jsonb,
  p_first_invoice_id text,
  p_recipient text
)
returns boolean
language plpgsql
set search_path to ''
as $function$
declare
  u uuid;
  k uuid;
  sid text;
  current_row public.membership_subscriptions%rowtype;
begin
  u:=(p_payload->>'user_id')::uuid;
  k:=(p_payload->>'reservation_key')::uuid;
  sid:=p_payload->>'stripe_subscription_id';
  if u is null or k is null or sid is null then
    raise exception 'Invalid membership mapping';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text||':membership:live',0));

  if not exists(
    select 1
    from internal.membership_contract_consents c
    join internal.membership_contract_versions v using(version)
    where c.user_id=u
      and c.reservation_key=k
      and v.approved_at is not null
      and c.version='membership-2026-12-07-v2'
      and c.immediate_supply is true
      and c.cancellation_acknowledged is true
      and c.recurring_consent is true
  ) then
    raise exception 'Verified membership consent missing';
  end if;

  perform public.apply_membership_live_event(p_payload);

  if p_first_invoice_id is null then
    return true;
  end if;

  select * into current_row
  from public.membership_subscriptions
  where stripe_subscription_id=sid
    and livemode
    and user_id=u;

  if not found or current_row.status<>'active' or current_row.current_period_end<=now() then
    raise exception 'First invoice needs reconciliation';
  end if;

  if not public.enqueue_membership_confirmation(
    sid,p_first_invoice_id,k,current_row.current_period_end,p_recipient
  ) then
    raise exception 'Confirmation enqueue failed';
  end if;

  return true;
end
$function$;

-- Claim only v2 membership receipts with all three recorded affirmative choices.
create or replace function public.claim_membership_confirmation_v2(p_limit integer)
returns table(
  subscription_id text,
  invoice_id text,
  recipient text,
  paid_pence integer,
  currency text,
  next_payment_at timestamptz,
  terms_version text,
  terms_text text,
  consented_at timestamptz,
  immediate_supply boolean,
  cancellation_acknowledged boolean,
  recurring_consent boolean,
  claim_token uuid
)
language sql
set search_path to ''
as $function$
  with candidates as (
    select o.subscription_id
    from internal.membership_confirmation_outbox o
    join internal.membership_contract_consents c on c.reservation_key=o.reservation_key
    join internal.membership_contract_versions v on v.version=c.version
    where o.status='pending'
      and o.claim_token is null
      and v.approved_at is not null
      and c.version='membership-2026-12-07-v2'
      and c.immediate_supply is true
      and c.cancellation_acknowledged is true
      and c.recurring_consent is true
    order by o.created_at,o.subscription_id
    limit greatest(0,least(coalesce(p_limit,0),1))
    for update of o skip locked
  ), claimed as (
    update internal.membership_confirmation_outbox o
    set status='claimed',claim_token=gen_random_uuid(),claimed_at=now()
    from candidates x
    where o.subscription_id=x.subscription_id
    returning o.*
  )
  select o.subscription_id,o.invoice_id,o.recipient,o.paid_pence,o.currency,
         o.next_payment_at,c.version,v.terms_text,c.consented_at,
         c.immediate_supply,c.cancellation_acknowledged,c.recurring_consent,
         o.claim_token
  from claimed o
  join internal.membership_contract_consents c on c.reservation_key=o.reservation_key
  join internal.membership_contract_versions v on v.version=c.version;
$function$;

revoke all on function public.claim_membership_confirmation_v2(integer) from public, anon, authenticated;
grant execute on function public.claim_membership_confirmation_v2(integer) to service_role;

alter table internal.membership_confirmation_outbox
  add column if not exists delivered_at timestamptz,
  add column if not exists bounced_at timestamptz,
  add column if not exists last_error text;

create or replace function public.record_membership_confirmation_delivery(
  p_provider_message_id text,
  p_recipient text,
  p_event text,
  p_event_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  changed integer;
begin
  if nullif(btrim(p_provider_message_id),'') is null
     or nullif(btrim(p_recipient),'') is null
     or p_event not in ('delivered','bounced')
     or p_event_at is null
     or p_event_at > clock_timestamp()+interval '2 days'
     or p_event_at < clock_timestamp()-interval '45 days' then
    return false;
  end if;

  update internal.membership_confirmation_outbox o
  set status=case when o.status='bounced' then 'bounced'
                  when p_event='bounced' then 'bounced' else 'delivered' end,
      delivered_at=case when p_event='delivered' and o.status<>'bounced'
                        then coalesce(o.delivered_at,p_event_at) else o.delivered_at end,
      bounced_at=case when p_event='bounced'
                      then coalesce(o.bounced_at,p_event_at) else o.bounced_at end,
      last_error=case when p_event='bounced'
                      then 'Postmark reported a bounced membership confirmation'
                      when o.status<>'bounced' then null else o.last_error end
  where o.provider_message_id=p_provider_message_id
    and lower(o.recipient)=lower(p_recipient)
    and o.status in ('accepted','delivered','bounced');

  get diagnostics changed=row_count;
  return changed=1;
end;
$function$;

revoke all on function public.record_membership_confirmation_delivery(text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.record_membership_confirmation_delivery(text,text,text,timestamptz) to service_role;
