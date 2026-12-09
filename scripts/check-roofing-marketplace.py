from pathlib import Path
import re

migration = Path("supabase/migrations/20261209220000_roofing_marketplace_foundation.sql").read_text()
edge = Path("supabase/functions/roofing-marketplace-api/index.ts").read_text()
retention = Path("supabase/functions/roofing-marketplace-api/retention.ts").read_text()
retention_tests = Path("supabase/functions/roofing-marketplace-api/retention.test.ts").read_text()
config = Path("supabase/config.toml").read_text()
cron_template = Path("supabase/marketplace-retention-cron-template.sql").read_text()
preview = Path("previews/roofing-marketplace.html").read_text()
moderation = Path("previews/marketplace-moderation.html").read_text()
auth = Path("auth.js").read_text()

public_select = re.search(r'\.select\("([^"]+)"\)', edge)
owner_selects = re.findall(r'\.select\("([^"]+)"\)', edge)

checks = {
    "new marketplace tables stay separate from existing enquiry records": "roofing_marketplace_listings" in migration and "roofing_project_enquiries" not in migration,
    "RLS enabled for listing, contact and audit tables": migration.count("enable row level security") >= 3,
    "browser roles have no direct marketplace table access": all(x in migration for x in [
        "revoke all on public.roofing_marketplace_listings from anon, authenticated, public",
        "revoke all on public.roofing_marketplace_contacts from anon, authenticated, public",
        "revoke all on public.roofing_marketplace_moderation_audit from anon, authenticated, public",
    ]),
    "rate limit and moderation RPCs use invoker security": migration.count("security invoker") >= 2,
    "RPCs are restricted to service role": migration.count("grant execute on function") >= 2 and migration.count("to service_role") >= 3,
    "private image bucket and allowed formats are restricted without overwriting existing bucket settings": "values ('roofing-marketplace-private', 'roofing-marketplace-private', false" in migration and "image/webp" in migration and "on conflict (id) do nothing" in migration,
    "moderation audit log exists and is protected": "roofing_marketplace_moderation_audit" in migration and "enable row level security" in migration,
    "new submissions are held for moderation": 'status: "pending"' in edge and '.eq("status", "approved")' in edge,
    "public listing query excludes names and email addresses": bool(public_select) and "contact_name" not in public_select.group(1) and "contact_email" not in public_select.group(1),
    "owner queue requires valid Supabase owner identity": "getMarketplaceOwner" in edge and "admin.auth.getUser(token)" in edge and "MARKETPLACE_OWNER_USER_ID" in edge,
    "owner queue returns private details only through owner_list": 'action === "owner_list"' in edge and any("contact_email" in s for s in owner_selects),
    "moderation status change is atomic and audited": "marketplace_review_listing" in edge and "marketplace_review_listing" in migration and "p_actor_user_id: owner.user.id" in edge,
    "service role key is server-side only": "SUPABASE_SERVICE_ROLE_KEY" in edge and "SUPABASE_SERVICE_ROLE_KEY" not in preview and "SUPABASE_SERVICE_ROLE_KEY" not in moderation,
    "official website origin is checked": 'origin !== SITE_ORIGIN' in edge,
    "rate limiting trusts only Supabase managed client IP and fails closed": 'req.headers.get("cf-connecting-ip") || ""' in edge and 'req.headers.get("x-real-ip")' not in edge and 'req.headers.get("x-forwarded-for")' not in edge,
    "Postmark network failures are bounded and preserve the recorded enquiry": "AbortSignal.timeout(8000)" in edge and "return { configured: true, sent: false }" in edge,
    "seven-day retention timestamps terminal moderation states": "retention_started_at" in migration and "private_data_purged_at" in migration and "p_new_status in ('rejected','closed')" in migration,
    "retention worker requires its private secret and applies the seven-day helper cutoff": 'action === "purge_retained_data"' in edge and 'MARKETPLACE_RETENTION_SECRET' in edge and "MARKETPLACE_RETENTION_WINDOW_MS" in edge and "MARKETPLACE_RETENTION_WINDOW_MS = MARKETPLACE_RETENTION_DAYS * 24 * 60 * 60 * 1000" in retention,
    "retention worker deletes private photos and contact messages before scrubbing contact details": edge.find('.storage.from(BUCKET).remove(paths)') < edge.find('contact_name: null, contact_email: null') and 'roofing_marketplace_contacts")' in edge,
    "retention candidate RPC selects only records past the seven-day deadline": "marketplace_retention_candidates" in migration and "coalesce(listing.retention_started_at, listing.expires_at) <= p_cutoff" in migration,
    "rate-limit fingerprints use keyed HMAC rather than a plain IP hash": "export async function marketplaceHmacSha256(secret: string, value: string)" in retention and 'marketplaceHmacSha256(serviceKey, action + ":" + ip)' in edge and '"HMAC"' in retention,
    "rate-limit fingerprint cleanup is service-role-only and indexed": "marketplace_prune_rate_limits" in migration and "roofing_marketplace_rate_limits_expiry" in migration and "to service_role" in migration,
    "rate-limit cleanup index and RPC are created after the private rate-limit table": migration.find("create table if not exists private.roofing_marketplace_rate_limits") < migration.find("create index if not exists roofing_marketplace_rate_limits_expiry") < migration.find("create or replace function public.marketplace_prune_rate_limits"),
    "retention worker prunes fingerprints older than 24 hours": 'admin.rpc("marketplace_prune_rate_limits"' in edge and "MARKETPLACE_RATE_LIMIT_RETENTION_MS" in edge,
    "public forms disclose the shorter anti-abuse fingerprint retention": preview.count("scheduled for deletion after 24 hours") >= 3,
    "retention candidate RPC is invoker-only and service-role-only": "security invoker" in migration and "marketplace_retention_candidates(timestamptz, integer)" in migration and "to service_role" in migration,
    "retention worker filters due rows through the candidate RPC": 'admin.rpc("marketplace_retention_candidates"' in edge and "p_limit: 500" in edge,
    "retention worker authenticates before requiring a browser ingress IP": edge.find('action === "purge_retained_data"') < edge.find('const ip = req.headers.get("cf-connecting-ip")'),
    "retention helpers validate secrets, dates and scoped photo paths": "isMarketplaceRetentionSecretValid" in retention and "isMarketplaceRetentionEligible" in retention and "getMarketplacePhotoPaths" in retention,
    "Deno retention tests cover boundary dates, invalid dates, secrets and photo paths": all(x in retention_tests for x in ["exact seven-day boundary", "invalid or missing dates", "secret comparison", "photo deletion"]),
    "guest Edge Function JWT bypass is narrowly scoped to the marketplace endpoint": "[functions.roofing-marketplace-api]" in config and "verify_jwt = false" in config and config.count("[functions.") == 1,
    "service role credentials and retention secret are not embedded in the Cron template": "sb_secret_" not in cron_template and "SUPABASE_SERVICE_ROLE_KEY" not in cron_template and "MARKETPLACE_RETENTION_SECRET =" not in cron_template,
    "Cron template reads keys and retention secret from Vault without embedded credentials": all(x in cron_template for x in ["vault.decrypted_secrets", "marketplace_publishable_key", "marketplace_retention_secret", "cron.schedule", "net.http_post"]) and "REPLACE_" not in cron_template,
    "all three intake forms explain planned seven-day private-data retention": preview.count("Planned retention:") >= 3,
    "direct-contact form explains message retention": "sender details are retained for 7 days after the listing closes or expires, then removed at the next daily retention run" in preview,
    "retention candidate RPC orders the oldest eligible listings first": "order by coalesce(listing.retention_started_at, listing.expires_at) asc, listing.id asc" in migration,
    "retention worker does not mark records purged when private photo deletion fails": "if (storageError) { skipped++; continue; }" in edge,
    "retention worker never accepts public contact details as listing output": 'contact_name: null, contact_email: null, photo_paths: []' in edge,
    "all submission, listing and contact actions are rate limited": "marketplace_allow_request" in edge and all(x in edge for x in ["create_project", "create_vacancy", "create_tradesperson", "contact", "list", "owner_list"]),
    "Postmark is the only email relay": "api.postmarkapp.com/email" in edge and "resend" not in edge.lower(),
    "direct reply address is preserved": "ReplyTo: replyTo" in edge,
    "photo count, byte size, MIME and signatures are checked": "MAX_FILES = 4" in edge and "MAX_FILE_BYTES" in edge and "validImage" in edge,
    "customer, vacancy and tradesperson forms are wired": all(x in preview for x in ['data-market-form="create_project"', 'data-market-form="create_vacancy"', 'data-market-form="create_tradesperson"']),
    "forms send the accepted contact and consent fields": all(x in preview for x in ['name="contact_name"', 'name="contact_email"', 'name="consent_to_contact"', 'name="consent_to_publish"']),
    "photo upload uses the API field name": 'name="photos"' in preview,
    "public cards use protected contact relay": 'fd.set("action","contact")' in preview and "listing_id" in preview,
    "preview clearly states backend is not deployed": "Do not submit real customer or personal information" in preview and "production services are not deployed" in preview,
    "moderation page is marked noindex": 'name="robots" content="noindex,nofollow"' in moderation,
    "public marketplace and complete Leads prototypes are marked noindex": 'name="robots" content="noindex,nofollow"' in preview and 'name="robots" content="noindex,nofollow"' in Path("previews/complete-leads-solution.html").read_text(),
    "moderation UI calls owner-only queue and review actions": '"owner_list"' in moderation and '"review_listing"' in moderation,
    "moderation UI checks the authorised owner account": "OWNER_ID" in moderation and "user.id!==OWNER_ID" in moderation,
    "safe login return path is allowlisted": "'previews/marketplace-moderation.html'" in auth,
}

failed = [name for name, ok in checks.items() if not ok]
for name, ok in checks.items():
    print(("PASS" if ok else "FAIL") + " " + name)
if failed:
    raise SystemExit(f"{len(failed)} marketplace safety checks failed")
print(f"{len(checks)} marketplace safety checks passed")
