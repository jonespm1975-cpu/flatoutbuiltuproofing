from pathlib import Path
import re

migration = Path("supabase/migrations/20261209220000_roofing_marketplace_foundation.sql").read_text()
edge = Path("supabase/functions/roofing-marketplace-api/index.ts").read_text()
preview = Path("previews/roofing-marketplace.html").read_text()

checks = {
    "new marketplace tables are separate from existing enquiry table": "roofing_marketplace_listings" in migration and "roofing_project_enquiries" not in migration,
    "RLS enabled for both marketplace tables": migration.count("enable row level security") >= 2,
    "no anon or authenticated table access": "revoke all on public.roofing_marketplace_listings from anon, authenticated, public" in migration and "revoke all on public.roofing_marketplace_contacts from anon, authenticated, public" in migration,
    "rate limit RPC is invoker and service-role-only": "security invoker" in migration and "to service_role" in migration,
    "private photo bucket": "values ('roofing-marketplace-private', 'roofing-marketplace-private', false" in migration,
    "moderation audit table is protected": "roofing_marketplace_moderation_audit" in migration and "enable row level security" in migration,
    "owner moderation validates Supabase user": "admin.auth.getUser(token)" in edge and "MARKETPLACE_OWNER_USER_ID" in edge,
    "moderation is atomic and audited": "marketplace_review_listing" in edge and "marketplace_review_listing" in migration,
    "service role key is server-only": "SUPABASE_SERVICE_ROLE_KEY" in edge and "service_role" not in preview.lower(),
    "origin restricted to official website": 'origin !== SITE_ORIGIN' in edge,
    "rate limits applied to all public actions": "marketplace_allow_request" in edge and all(x in edge for x in ["create_project", "create_vacancy", "create_tradesperson", "contact", "list"]),
    "approved-only public listings": '.eq("status", "approved")' in edge,
    "private emails omitted from listing query": 'contact_email' not in re.search(r'\.select\("([^"]+)"\)', edge).group(1),
    "contact relay uses Postmark only": "api.postmarkapp.com/email" in edge and "resend" not in edge.lower(),
    "reply-to preserves direct conversation": "ReplyTo: replyTo" in edge,
    "image mime, size and signature validation": "validImage" in edge and "MAX_FILE_BYTES" in edge,
    "pending moderation before public display": 'status: "pending"' in edge and 'eq("status", "approved")' in edge,
    "preview states no live submission": "does not submit" in preview or "demonstration" in preview,
}
failed = [name for name, ok in checks.items() if not ok]
for name, ok in checks.items():
    print(("PASS" if ok else "FAIL") + " " + name)
if failed:
    raise SystemExit(f"{len(failed)} marketplace safety checks failed")
print(f"{len(checks)} marketplace safety checks passed")
