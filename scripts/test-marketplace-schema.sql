-- Runs only against the disposable PostgreSQL service in GitHub Actions.
-- This file must never be pointed at the live Supabase project.

DO $$
DECLARE
  v_rls boolean;
  v_bucket_public boolean;
BEGIN
  IF has_schema_privilege('anon', 'private', 'USAGE')
     OR has_schema_privilege('authenticated', 'private', 'USAGE') THEN
    RAISE EXCEPTION 'browser roles must not use the private schema';
  END IF;
  IF NOT has_schema_privilege('service_role', 'private', 'USAGE') THEN
    RAISE EXCEPTION 'service_role must be able to use the private schema';
  END IF;

  IF has_table_privilege('anon', 'private.marketplace_requests', 'SELECT')
     OR has_table_privilege('authenticated', 'private.marketplace_requests', 'SELECT')
     OR has_table_privilege('anon', 'private.marketplace_trade_profiles', 'SELECT')
     OR has_table_privilege('authenticated', 'private.marketplace_trade_profiles', 'SELECT') THEN
    RAISE EXCEPTION 'browser roles must not read private marketplace records';
  END IF;

  IF has_function_privilege('anon', 'public.marketplace_create_request(jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.marketplace_create_request(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'browser roles must not execute private marketplace write RPCs';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.marketplace_create_request(jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.marketplace_consume_rate_limit(text,integer,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role must be allowed to execute the marketplace RPCs';
  END IF;

  SELECT c.relrowsecurity INTO v_rls
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'private' AND c.relname = 'marketplace_requests';
  IF v_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'RLS must be enabled for private marketplace requests';
  END IF;

  SELECT public INTO v_bucket_public FROM storage.buckets WHERE id = 'marketplace-photos';
  IF v_bucket_public IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'marketplace photo bucket must be private';
  END IF;
END;
$$;

-- Check the service-role execution path and the narrow input contract.
SET ROLE service_role;
SET request.jwt.claim.role = 'service_role';
SELECT public.marketplace_create_request(
  '{"request_type":"customer_project","roofing_discipline":"Built-Up / flat roofing","property_type":"Garage","outward_postcode_area":"PO7","description":"Test-only roof renewal request for the disposable marketplace schema.","timescale":"Within a month","contact_email":"fixture@example.com","allow_email_contact":true,"allow_phone_contact":false}'::jsonb
);
RESET ROLE;

DO $$
BEGIN
  IF (SELECT count(*) FROM private.marketplace_requests) <> 1 THEN
    RAISE EXCEPTION 'service-role write did not create exactly one test record';
  END IF;
  IF EXISTS (
    SELECT 1 FROM private.marketplace_requests
    WHERE contact_email <> 'fixture@example.com'
       OR status <> 'pending_review'
       OR outward_postcode_area <> 'PO7'
  ) THEN
    RAISE EXCEPTION 'test record did not retain the expected private/pending values';
  END IF;
END;
$$;

-- A SECURITY DEFINER function must still enforce its server-role claim check.
SET request.jwt.claim.role = 'anon';
DO $$
BEGIN
  BEGIN
    PERFORM public.marketplace_create_request('{}'::jsonb);
    RAISE EXCEPTION 'expected the non-service role claim to be rejected';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'not authorised' THEN
      RAISE;
    END IF;
  END;
END;
$$;
RESET request.jwt.claim.role;
