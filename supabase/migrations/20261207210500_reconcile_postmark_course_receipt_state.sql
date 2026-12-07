-- Keep Postmark course-confirmation state aligned with the purchase record
-- and the retired legacy outbox. This migration is a draft preview only;
-- do not apply to production until the owner approves the release.

create or replace function public.finish_future_contract_confirmation(
  p_session_id text,
  p_claim_token uuid,
  p_outcome text,
  p_provider_message_id text default null,
  p_details text default null
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  changed integer;
begin
  if p_session_id is null or p_claim_token is null or p_outcome is null
     or p_outcome not in ('accepted','review') then
    return false;
  end if;

  if p_outcome='accepted'
     and nullif(btrim(p_provider_message_id),'') is null then
    return false;
  end if;

  update internal.future_contract_confirmation_jobs q
  set status=p_outcome,
      provider_name=case when p_outcome='accepted' then 'postmark' else q.provider_name end,
      provider_message_id=case when p_outcome='accepted' then left(p_provider_message_id,255) else q.provider_message_id end,
      accepted_at=case when p_outcome='accepted' then clock_timestamp() else q.accepted_at end,
      last_error=case when p_outcome='review' then left(coalesce(p_details,'Provider outcome requires manual review'),300) else null end,
      lease_token=null,
      lease_until=null,
      updated_at=clock_timestamp()
  where q.stripe_checkout_session_id=p_session_id
    and q.status='leased'
    and q.lease_token=p_claim_token
    and q.lease_until>clock_timestamp();

  get diagnostics changed=row_count;
  if changed<>1 then
    return false;
  end if;

  if p_outcome='accepted' then
    -- "sent" means Postmark accepted the message. Delivery and bounce
    -- evidence remains separately recorded on the Postmark queue row.
    update public.purchase_confirmations p
    set confirmation_email_status='sent',
        confirmation_email_sent_at=coalesce(p.confirmation_email_sent_at,clock_timestamp()),
        confirmation_email_error=null
    where p.stripe_checkout_session_id=p_session_id
      and p.confirmation_email_status='pending';

    get diagnostics changed=row_count;
    if changed<>1 then
      raise exception 'Purchase confirmation status could not be reconciled';
    end if;

    -- The legacy worker is retired. Mark its paired row accepted so it
    -- cannot be mistaken for a pending retry or create duplicate sends.
    update internal.live_purchase_email_outbox q
    set status='accepted',
        attempts=greatest(q.attempts,1),
        provider_message_id=left(p_provider_message_id,255),
        last_error=null,
        lease_token=null,
        lease_until=null,
        updated_at=clock_timestamp()
    where q.stripe_checkout_session_id=p_session_id
      and q.status in ('pending','leased','failed');

    get diagnostics changed=row_count;
    if changed>1 then
      raise exception 'More than one legacy outbox row matched the purchase';
    end if;
  else
    update public.purchase_confirmations p
    set confirmation_email_status='failed',
        confirmation_email_error=left(coalesce(p_details,'Provider outcome requires manual review'),500)
    where p.stripe_checkout_session_id=p_session_id
      and p.confirmation_email_status='pending';

    get diagnostics changed=row_count;
    if changed<>1 then
      raise exception 'Purchase confirmation failure status could not be reconciled';
    end if;

    -- The new queue is now in manual review; do not leave the retired
    -- outbox looking retryable.
    update internal.live_purchase_email_outbox q
    set status='failed',
        last_error=left(coalesce(p_details,'Provider outcome requires manual review'),500),
        lease_token=null,
        lease_until=null,
        updated_at=clock_timestamp()
    where q.stripe_checkout_session_id=p_session_id
      and q.status in ('pending','leased');
  end if;

  return true;
end;
$function$;
