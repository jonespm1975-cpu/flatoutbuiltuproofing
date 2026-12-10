-- Disposable PostgreSQL 16 only. Never point this test file at production.
DO $$
DECLARE
  v_rls boolean;
  v_public_bucket boolean;
  v_security_definer boolean;
BEGIN
  IF has_schema_privilege('anon','private','USAGE')
     OR has_schema_privilege('authenticated','private','USAGE') THEN
    RAISE EXCEPTION 'browser roles must not use the private schema';
  END IF;
  IF has_table_privilege('anon','private.roofing_marketplace_rate_limits','SELECT')
     OR has_table_privilege('authenticated','private.roofing_marketplace_rate_limits','SELECT')
     OR has_table_privilege('anon','public.roofing_marketplace_listings','SELECT')
     OR has_table_privilege('authenticated','public.roofing_marketplace_listings','SELECT')
     OR has_table_privilege('anon','public.roofing_marketplace_contacts','SELECT')
     OR has_table_privilege('authenticated','public.roofing_marketplace_contacts','SELECT')
     OR has_table_privilege('anon','public.roofing_marketplace_moderation_audit','SELECT')
     OR has_table_privilege('authenticated','public.roofing_marketplace_moderation_audit','SELECT')
     OR has_table_privilege('anon','public.roofing_marketplace_usage_events','SELECT')
     OR has_table_privilege('authenticated','public.roofing_marketplace_usage_events','SELECT') THEN
    RAISE EXCEPTION 'browser roles must not read private marketplace tables';
  END IF;
  IF has_function_privilege('anon','public.marketplace_allow_request(text,integer,integer)','EXECUTE')
     OR has_function_privilege('authenticated','public.marketplace_allow_request(text,integer,integer)','EXECUTE')
     OR has_function_privilege('anon','public.marketplace_review_listing(uuid,text,uuid)','EXECUTE')
     OR has_function_privilege('authenticated','public.marketplace_review_listing(uuid,text,uuid)','EXECUTE')
     OR has_function_privilege('anon','public.marketplace_record_contact(uuid,text,text,text,text,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.marketplace_record_contact(uuid,text,text,text,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.marketplace_purge_listing_private_data(uuid,timestamp with time zone)','EXECUTE')
     OR has_function_privilege('authenticated','public.marketplace_purge_listing_private_data(uuid,timestamp with time zone)','EXECUTE') THEN
    RAISE EXCEPTION 'browser roles must not execute marketplace RPCs';
  END IF;
  IF NOT has_function_privilege('service_role','public.marketplace_allow_request(text,integer,integer)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.marketplace_review_listing(uuid,text,uuid)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.marketplace_record_contact(uuid,text,text,text,text,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.marketplace_purge_listing_private_data(uuid,timestamp with time zone)','EXECUTE') THEN
    RAISE EXCEPTION 'service role must execute server-only RPCs';
  END IF;
  SELECT c.relrowsecurity INTO v_rls
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='roofing_marketplace_listings';
  IF v_rls IS DISTINCT FROM true THEN RAISE EXCEPTION 'listing RLS is not enabled'; END IF;
  SELECT c.relrowsecurity INTO v_rls
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='private' AND c.relname='roofing_marketplace_rate_limits';
  IF v_rls IS DISTINCT FROM true THEN RAISE EXCEPTION 'rate-limit RLS is not enabled'; END IF;
  SELECT prosecdef INTO v_security_definer
    FROM pg_proc WHERE oid='public.marketplace_allow_request(text,integer,integer)'::regprocedure;
  IF v_security_definer IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'rate limiting RPC must remain SECURITY INVOKER';
  END IF;
  SELECT public INTO v_public_bucket FROM storage.buckets WHERE id='roofing-marketplace-private';
  IF v_public_bucket IS DISTINCT FROM false THEN RAISE EXCEPTION 'photo bucket must be private'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='roofing_marketplace_listings'
      AND column_name='contact_phone'
  ) THEN RAISE EXCEPTION 'phone contact field is missing'; END IF;
END;
$$;

SET ROLE service_role;
INSERT INTO public.roofing_marketplace_listings (
 listing_type,headline,category,area,description,contact_name,contact_email,
 contact_phone,allow_email_contact,allow_phone_contact,consent_to_contact,consent_to_process,consent_to_accuracy,consent_to_publish,
 property_type,status
) VALUES (
 'project','Disposable roof renewal test','Built-up felt','PO7',
 'Fixture only. Disposable test row for listing and moderation checks.',
 'Test Owner','fixture@example.com','07123456789',true,true,true,true,true,true,'Residential','pending'
);
SELECT public.marketplace_allow_request(repeat('a',64),5,600);
INSERT INTO public.roofing_marketplace_listings (
 listing_type,headline,category,area,description,contact_name,contact_phone,
 allow_email_contact,allow_phone_contact,consent_to_contact,consent_to_process,consent_to_accuracy,consent_to_publish,
 company_name,people_type,headcount,duration,status
) VALUES (
 'vacancy','Roofing operatives wanted','Skilled roofers','M1',
 'Fixture only. A test phone-only vacancy for database constraints.',
 'Fixture Manager','07123456789',false,true,true,true,true,true,
 'Fixture Roofing Ltd','Skilled roofers','2-3','Several weeks','pending'
);
INSERT INTO public.roofing_marketplace_listings (
 listing_type,headline,category,area,description,contact_name,contact_email,
 allow_email_contact,allow_phone_contact,consent_to_contact,consent_to_process,consent_to_accuracy,consent_to_publish,
 display_name,status
) VALUES (
 'tradesperson','Experienced roofer available','Built-up roofer','GU34',
 'Fixture only. A test email-only tradesperson profile.',
 'Fixture Worker','worker@example.com',true,false,true,true,true,true,
 'Fixture Trade Name','pending'
);
INSERT INTO public.roofing_marketplace_usage_events (event_name,section,source_category)
VALUES ('job_search','jobs','Search');
SELECT public.marketplace_review_listing(
 (SELECT id FROM public.roofing_marketplace_listings WHERE headline='Disposable roof renewal test'),
 'approved','00000000-0000-0000-0000-000000000001'
);
DO $$
DECLARE v_status text; v_audit integer;
BEGIN
 SELECT status INTO v_status FROM public.roofing_marketplace_listings
   WHERE headline='Disposable roof renewal test';
 SELECT count(*) INTO v_audit FROM public.roofing_marketplace_moderation_audit
   WHERE new_status='approved' AND actor_user_id='00000000-0000-0000-0000-000000000001';
 IF v_status <> 'approved' OR v_audit <> 1 THEN
   RAISE EXCEPTION 'moderation transition and audit were not atomic';
 END IF;
END;
$$;
-- A contact made while the listing is approved must be recorded.
DO $contact_test$
DECLARE v_contact_id uuid;
BEGIN
 v_contact_id := public.marketplace_record_contact(
   (SELECT id FROM public.roofing_marketplace_listings WHERE headline='Disposable roof renewal test'),
   'Test Enquirer','enquirer@example.com',null,'email','Please contact me about this test roof.'
 );
 IF v_contact_id IS NULL THEN RAISE EXCEPTION 'approved listing contact was not recorded'; END IF;
END;
$contact_test$;
SELECT public.marketplace_review_listing(
 (SELECT id FROM public.roofing_marketplace_listings WHERE headline='Disposable roof renewal test'),
 'closed','00000000-0000-0000-0000-000000000001'
);
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.roofing_marketplace_listings
   WHERE headline='Disposable roof renewal test' AND status='closed' AND retention_started_at IS NOT NULL) THEN
   RAISE EXCEPTION 'terminal moderation state must start the retention clock';
 END IF;
END;
$$;

-- Prove retention removes the earlier contact and blocks new contacts.
SELECT public.marketplace_purge_listing_private_data(
 (SELECT id FROM public.roofing_marketplace_listings WHERE headline='Disposable roof renewal test'),
 now() + interval '1 second'
);
DO $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM public.roofing_marketplace_listings
   WHERE headline = 'Disposable roof renewal test'
     AND contact_name IS NULL AND contact_email IS NULL AND contact_phone IS NULL
     AND NOT allow_email_contact AND NOT allow_phone_contact
     AND NOT consent_to_contact AND private_data_purged_at IS NOT NULL
 ) OR EXISTS (
   SELECT 1 FROM public.roofing_marketplace_contacts c
   JOIN public.roofing_marketplace_listings l ON l.id=c.listing_id
   WHERE l.headline='Disposable roof renewal test'
 ) OR public.marketplace_record_contact(
   (SELECT id FROM public.roofing_marketplace_listings WHERE headline='Disposable roof renewal test'),
   'Late Enquirer','late@example.com',null,'email','This must be rejected after the privacy purge.'
 ) IS NOT NULL THEN
   RAISE EXCEPTION 'retention scrub did not remove contact data or block later contact';
 END IF;
END;
$$;
RESET ROLE;

DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.roofing_marketplace_usage_events
   WHERE event_name='job_search' AND section='jobs' AND source_category='Search') THEN
   RAISE EXCEPTION 'service-role aggregate event insert failed';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM public.roofing_marketplace_listings
   WHERE listing_type='vacancy' AND area='M1' AND allow_phone_contact AND NOT allow_email_contact
     AND contact_email IS NULL AND contact_phone='07123456789') THEN
   RAISE EXCEPTION 'phone-only company contact preference was not preserved';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM public.roofing_marketplace_listings
   WHERE listing_type='tradesperson' AND allow_email_contact AND NOT allow_phone_contact
     AND contact_phone IS NULL AND display_name='Fixture Trade Name') THEN
   RAISE EXCEPTION 'email-only trade profile preference was not preserved';
 END IF;

 IF EXISTS (SELECT 1 FROM information_schema.columns
   WHERE table_schema='public' AND table_name='roofing_marketplace_usage_events'
     AND column_name IN ('ip_address','email','phone','contact_name','message','description','photo_path','user_id')) THEN
   RAISE EXCEPTION 'aggregate activity table contains personal or content fields';
 END IF;
END;
$$;

-- The database refuses full postal addresses and requires outward districts only.
DO $$
BEGIN
 BEGIN
   INSERT INTO public.roofing_marketplace_listings (
     listing_type,headline,category,area,description,contact_name,contact_email,
     allow_email_contact,allow_phone_contact,consent_to_contact,consent_to_process,consent_to_accuracy,consent_to_publish
   ) VALUES ('project','Invalid full address','Other','12 Main Street',
     'A deliberately invalid full address fixture.','Test Owner','bad@example.com',true,false,true,true,true,true);
   RAISE EXCEPTION 'expected a full address to be rejected';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
END;
$$;

-- Contact-method constraints: a listing must have at least one permitted route
-- and the corresponding contact value must exist.
DO $$
BEGIN
 BEGIN
   INSERT INTO public.roofing_marketplace_listings (
     listing_type,headline,category,area,description,contact_name,
     allow_email_contact,allow_phone_contact,consent_to_contact,consent_to_process,consent_to_accuracy,consent_to_publish
   ) VALUES ('project','Invalid contact fixture','Other','PO7',
     'A deliberately invalid contact fixture.','Test Owner',false,false,true,true,true,true);
   RAISE EXCEPTION 'expected missing contact permission to be rejected';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 BEGIN
   INSERT INTO public.roofing_marketplace_listings (
     listing_type,headline,category,area,description,contact_name,
     contact_phone,allow_email_contact,allow_phone_contact,consent_to_contact,consent_to_process,consent_to_accuracy,consent_to_publish
   ) VALUES ('project','Invalid phone fixture','Other','PO7',
     'A deliberately invalid contact fixture.','Test Owner',null,false,true,true,true,true,true);
   RAISE EXCEPTION 'expected missing opted-in phone to be rejected';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
END;
$$;
