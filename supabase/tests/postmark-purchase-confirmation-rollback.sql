begin isolation level repeatable read;
do $test$
declare sid text:='cs_live_fobur_rollback_check_' || gen_random_uuid(); owner_id uuid; token uuid; recipient text; msg text:=gen_random_uuid()::text;
begin
if exists(select 1 from internal.future_contract_confirmation_jobs) then raise exception 'Queue is not isolated'; end if;
select id into strict owner_id from auth.users where lower(email) in ('flatoutbuiltuproofing@gmail.com','jonespm1975@gmail.com') order by case lower(email) when 'flatoutbuiltuproofing@gmail.com' then 0 else 1 end limit 1;
insert into public.purchase_confirmations(stripe_checkout_session_id,user_id,course_id,paid_amount_pence,currency,consent_recorded_at,terms_version) values(sid,owner_id,'beginner-training-course',999,'gbp',now(),'2026-11-21-course-v1');
select claim_token,recipient_email into strict token,recipient from public.claim_future_contract_confirmations(1) where session_id=sid;
if exists(select 1 from public.claim_future_contract_confirmations(1)) then raise exception 'duplicate claim'; end if;
if not public.finish_future_contract_confirmation(sid,token,'accepted',msg,null) then raise exception 'finish failed'; end if;
if not exists(
  select 1 from public.purchase_confirmations
  where stripe_checkout_session_id=sid
    and confirmation_email_status='sent'
    and confirmation_email_sent_at is not null
    and confirmation_email_error is null
) then raise exception 'purchase confirmation status was not reconciled'; end if;
if not exists(
  select 1 from internal.live_purchase_email_outbox
  where stripe_checkout_session_id=sid
    and status='accepted'
    and provider_message_id=msg
    and lease_token is null and lease_until is null
) then raise exception 'legacy outbox was not reconciled'; end if;
if public.finish_future_contract_confirmation(sid,token,'accepted',msg,null) then raise exception 'duplicate finish'; end if;
if not public.record_future_contract_delivery(msg,recipient,'delivered',now()) or not public.record_future_contract_delivery(msg,recipient,'delivered',now()) then raise exception 'delivery replay failed'; end if;
if not public.record_future_contract_delivery(msg,recipient,'bounced',now()) or not public.record_future_contract_delivery(msg,recipient,'delivered',now()) then raise exception 'bounce failed'; end if;
if not exists(select 1 from internal.future_contract_confirmation_jobs where stripe_checkout_session_id=sid and status='bounced' and attempts=1) then raise exception 'bounce ordering failed'; end if;
if not exists(select 1 from public.purchase_confirmations where stripe_checkout_session_id=sid and confirmation_email_status='failed' and confirmation_email_error='Postmark reported a bounced confirmation email') then raise exception 'bounced purchase confirmation status was not reconciled'; end if;
if not exists(select 1 from internal.live_purchase_email_outbox where stripe_checkout_session_id=sid and status='failed' and last_error='Postmark reported a bounced confirmation email') then raise exception 'bounced legacy outbox was not reconciled'; end if;
if exists(select 1 from public.claim_future_contract_confirmations(1)) then raise exception 'unexpected second send'; end if;

-- A provider rejection/ambiguous outcome must close both receipt records for manual review.
declare sid2 text:='cs_live_fobur_review_check_' || gen_random_uuid(); token2 uuid;
begin
 insert into public.purchase_confirmations(stripe_checkout_session_id,user_id,course_id,paid_amount_pence,currency,consent_recorded_at,terms_version)
 values(sid2,owner_id,'beginner-training-course',999,'gbp',now(),'2026-11-21-course-v1');
 select claim_token into strict token2 from public.claim_future_contract_confirmations(1) where session_id=sid2;
 if not public.finish_future_contract_confirmation(sid2,token2,'review',null,'Fixture provider rejection') then raise exception 'review finish failed'; end if;
 if not exists(select 1 from public.purchase_confirmations where stripe_checkout_session_id=sid2 and confirmation_email_status='failed' and confirmation_email_error='Fixture provider rejection') then raise exception 'purchase confirmation failure status was not reconciled'; end if;
 if not exists(select 1 from internal.live_purchase_email_outbox where stripe_checkout_session_id=sid2 and status='failed' and lease_token is null and lease_until is null) then raise exception 'legacy outbox failure was not reconciled'; end if;
end;
end $test$;
select 'passed enqueue, claim, provider acceptance reconciliation, duplicate finish, delivery replay, terminal bounce, manual-review reconciliation' as test;
rollback;