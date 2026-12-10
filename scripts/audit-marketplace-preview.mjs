import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const page = read("../marketplace-preview.html");
const ownerPage = read("../marketplace-owner.html");
const leads = read("../roofing-main-repair.js");
const index = read("../index.html");
const schema = read("../supabase/preview/marketplace_schema.sql");
const edge = read("../supabase/preview/marketplace-intake-preview/index.ts");

const tabNames = [...page.matchAll(/data-tab="([^"]+)"/g)].map((match) => match[1]);
const panelNames = [...page.matchAll(/id="panel-([^"]+)"/g)].map((match) => match[1]);
const inlineScripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];
const publicListSection = edge.slice(edge.indexOf('if (action === "list")'), edge.indexOf('if (action === "owner_list")'));
const usageTableDefinition = schema.slice(schema.indexOf("create table if not exists public.roofing_marketplace_usage_events"));
const usageTableOnly = usageTableDefinition.slice(0, usageTableDefinition.indexOf("\n);") + 3);

assert.equal(new Set(tabNames).size, 5, "Expected five unique marketplace tabs");
assert.equal(new Set(panelNames).size, 5, "Expected five unique marketplace panels");
assert.deepEqual([...new Set(tabNames)], ["jobs", "customer", "contractors", "labour", "worker"]);
assert.deepEqual([...new Set(panelNames)], ["jobs", "contractors", "customer", "labour", "worker"]);
assert.equal(inlineScripts.length, 1, "Expected one controlled inline preview script");
new Script(inlineScripts[0][1], { filename: "marketplace-preview.inline.js" });
new Script(leads, { filename: "roofing-main-repair.js" });

const checks = [
  ["uses the official Flat Out logo", /assets\/flat-out-built-up-roofing-logo\.svg/.test(page)],
  ["keeps the preview page out of search indexing", /name="robots" content="noindex,nofollow"/.test(page)],
  ["keeps the marketplace in the branded black-and-gold design", /--gold:#d8ad5d/.test(page) && /--bg:#070707/.test(page)],
  ["has five distinct accessible marketplace journeys", /role="tablist"/.test(page) && tabNames.length === 5],
  ["pairs every tab with an existing panel", [...new Set(tabNames)].every((name) => panelNames.includes(name))],
  ["supports Arrow, Home and End keyboard navigation", /event\.key==="ArrowRight"/.test(inlineScripts[0][1]) && /event\.key==="ArrowLeft"/.test(inlineScripts[0][1]) && /event\.key==="Home"/.test(inlineScripts[0][1]) && /event\.key==="End"/.test(inlineScripts[0][1])],
  ["uses a roving tab stop for keyboard access", /tab\.tabIndex=active\?0:-1/.test(inlineScripts[0][1])],
  ["keeps guest customer posting explicit", /No account required in the planned customer journey/.test(page)],
  ["provides separate email and phone permission choices", /customer-email-ok/.test(page) && /customer-phone-ok/.test(page) && /worker-email-ok/.test(page) && /worker-phone-ok/.test(page)],
  ["validates phone contact only when selected", /if\(phoneChecked&&!validPhone\(phoneValue\)\)/.test(inlineScripts[0][1])],
  ["requests general postcode areas rather than full addresses", /outward postcode/i.test(page) && /do not enter a full home address/i.test(page)],
  ["supports local photo previews with object-URL cleanup", /URL\.createObjectURL/.test(inlineScripts[0][1]) && /URL\.revokeObjectURL/.test(inlineScripts[0][1])],
  ["limits local photo previews to four JPEG, PNG or WebP images up to 4 MB", /files\.length>4/.test(inlineScripts[0][1]) && /4\*1024\*1024/.test(inlineScripts[0][1])],
  ["keeps preview forms demonstrative and non-submitting", /Preview only: no information has been sent, stored or published/.test(inlineScripts[0][1]) && !/<form\b[^>]*\baction\s*=/i.test(page)],
  ["contains no browser-side network submission or analytics beacon", !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(page)],
  ["does not expose service-role credentials in browser markup", !/SUPABASE_SERVICE_ROLE_KEY|POSTMARK_SERVER_TOKEN|MARKETPLACE_RATE_LIMIT_PEPPER/.test(page)],
  ["routes the existing Leads button to this isolated preview", /marketplace-preview\.html\?roof=/.test(leads)],
  ["keeps the existing four-page homepage and artwork markup intact", /page-panel/.test(index) && /id="stack"/.test(index) && /data:image\/webp;base64,/.test(index)],
  ["uses separate marketplace listing, contact and moderation tables", schema.includes("create table if not exists public.roofing_marketplace_listings") && schema.includes("create table if not exists public.roofing_marketplace_contacts") && schema.includes("create table if not exists public.roofing_marketplace_moderation_audit")],
  ["enables RLS on all private marketplace records", (schema.match(/enable row level security/gi) || []).length >= 3],
  ["revokes browser-role access to private marketplace records", schema.includes("revoke all on schema private from public, anon, authenticated") && schema.includes("revoke all on public.roofing_marketplace_listings from anon, authenticated, public") && schema.includes("revoke all on public.roofing_marketplace_contacts from anon, authenticated, public")],
  ["restricts rate-limit and moderation RPC execution to service_role", schema.includes("grant execute on function public.marketplace_allow_request") && schema.includes("grant execute on function public.marketplace_review_listing") && schema.includes("revoke all on function public.marketplace_review_listing")],
  ["uses a private photo bucket and fails closed on unsafe existing bucket settings", schema.includes("values ('roofing-marketplace-private', 'roofing-marketplace-private', false") && schema.toLowerCase().includes("file_size_limit is not null") && schema.includes("RAISE EXCEPTION 'roofing-marketplace-private bucket")],
  ["fails closed until the Supabase ingress IP header passes a spoofed-header verification", edge.includes("MARKETPLACE_TRUSTED_IP_HEADER_VERIFIED") && edge.includes("cf-connecting-ip") && !edge.includes('req.headers.get("x-forwarded-for")') && !edge.includes('req.headers.get("x-real-ip")')],
  ["uses an HMAC-SHA-256 server-side rate key after ingress verification", edge.includes("MARKETPLACE_RATE_LIMIT_PEPPER") && edge.includes('hmacSha256Hex(ratePepper, action + ":" + ip)') && edge.includes('from "./crypto.ts"')],
  ["checks the official website origin", edge.includes("origin && origin !== SITE_ORIGIN") && edge.includes("Access-Control-Allow-Origin")],
  ["keeps the Supabase service key inside the Edge Function", edge.includes("SUPABASE_SERVICE_ROLE_KEY") && !page.includes("SUPABASE_SERVICE_ROLE_KEY")],
  ["accepts valid two-character outward postcode districts such as M1", schema.includes("char_length(area) between 2 and 4") && edge.includes("const validArea")],
  ["publishes only approved, unexpired listings without private contact fields", publicListSection.includes('.eq("status", "approved")') && publicListSection.includes('.gt("expires_at"') && !/contact_name|contact_email|contact_phone/.test(publicListSection)],
  ["keeps original uploaded photos private until EXIF and GPS metadata stripping is verified", !publicListSection.includes("createSignedUrl") && !publicListSection.includes("photo_paths") && edge.includes("EXIF/GPS metadata stripping")],
  ["keeps the private owner queue behind a verified owner JWT and server-side owner ID", edge.includes('action === "owner_list"') && edge.includes("admin.auth.getUser(token)") && edge.includes("MARKETPLACE_OWNER_USER_ID")],
  ["returns customer phone details only after explicit phone-contact permission", edge.includes('contactMethod === "phone" && (!listing.allow_phone_contact || !listing.contact_phone)') && edge.includes('contact_method: "phone", phone: listing.contact_phone')],
  ["sends email contact only when the listing explicitly permits it", edge.includes('contactMethod === "email" && (!listing.allow_email_contact || !listing.contact_email)') && edge.includes("api.postmarkapp.com/email")],
  ["uses Postmark only and disables open/link tracking", edge.includes("api.postmarkapp.com/email") && edge.includes("TrackOpens: false") && edge.includes('TrackLinks: "None"') && !edge.toLowerCase().includes("resend")],
  ["keeps Postmark network requests bounded", edge.includes("AbortSignal.timeout(8000)")],
  ["validates photo count, size, MIME and image signatures", edge.includes("MAX_FILES = 4") && edge.includes("MAX_FILE_BYTES = 4 * 1024 * 1024") && edge.includes("validImage")],
  ["starts seven-day retention after terminal moderation or expiry", schema.includes("retention_started_at") && schema.includes("private_data_purged_at") && edge.includes("7 * 24 * 60 * 60 * 1000")],
  ["retention requires a server-only secret and removes photos, messages and all contact fields atomically", edge.includes("MARKETPLACE_RETENTION_SECRET") && edge.includes("admin.storage.from(BUCKET).remove(paths)") && edge.includes("marketplace_purge_listing_private_data") && schema.includes("delete from public.roofing_marketplace_contacts where listing_id = p_listing_id") && schema.includes("contact_phone = null") && schema.includes("allow_phone_contact = false")],
  ["contact creation and retention cleanup serialize on the listing row", edge.includes("marketplace_record_contact") && edge.includes("marketplace_purge_listing_private_data") && schema.includes("marketplace_record_contact") && schema.includes("marketplace_purge_listing_private_data") && (schema.match(/for update/gi) || []).length >= 3],
  ["uses atomic moderation status changes with audit records", edge.includes("marketplace_review_listing") && schema.includes("marketplace_review_listing") && schema.includes("roofing_marketplace_moderation_audit")],
  ["validates email and phone contact choices independently at submission", edge.includes("allowEmailContact") && edge.includes("allowPhoneContact") && edge.includes("phoneOk(contactPhone)") && edge.includes("emailOk(contactEmail)")],
  ["aligns guest customer form fields with the project API", page.includes('name="action" value="create_project"') && page.includes('name="property_type"') && page.includes('name="consent_to_publish"') && page.includes('name="contact_name"')],
  ["aligns company vacancy form fields with workforce API", page.includes('name="action" value="create_vacancy"') && page.includes('name="company_name"') && page.includes('name="people_type"') && page.includes('name="headcount"') && page.includes('name="duration"')],
  ["aligns tradesperson form fields with profile API", page.includes('name="action" value="create_tradesperson"') && page.includes('name="display_name"') && page.includes('name="availability"') && page.includes('name="contact_name"')],
  ["requires an explicit publication choice and at least one contact method in all journeys", page.includes('name="consent_to_publish"') && (page.match(/name="allow_email_contact"/g) || []).length === 3 && (page.match(/name="allow_phone_contact"/g) || []).length === 3],
  ["requires processing and accuracy confirmations in all three server submissions", (page.match(/name="consent_to_process"/g) || []).length === 3 && (page.match(/name="consent_to_accuracy"/g) || []).length === 3 && edge.includes('consentProcess = form.get("consent_to_process") === "true"') && edge.includes('consentAccuracy = form.get("consent_to_accuracy") === "true"') && schema.includes("consent_to_process boolean not null") && schema.includes("consent_to_accuracy boolean not null")],
  ["validates selected email contact in the browser before demo confirmation", page.includes("function validEmail") && page.includes("emailChecked&&!validEmail(emailValue)")],
  ["rejects full addresses in both the API and database", edge.includes("const validArea") && edge.includes("!validArea(area)") && schema.includes("char_length(area) between 2 and 4")],
  ["stores project type, company staffing requirements and public trade display name", schema.includes("property_type text") && schema.includes("people_type text") && schema.includes("headcount text") && schema.includes("duration text") && schema.includes("display_name text")],
  ["keeps the tradesperson public display name separate from private contact name", edge.includes("display_name: listingType === \"tradesperson\" ? displayName : null") && edge.includes("contact_name: contactName")],
  ["uses the backend 4 MB photo limit in the browser preview", page.includes("4 MB per image") && inlineScripts[0][1].includes("4*1024*1024")],
  ["records aggregate activity events without personal data", schema.includes("create table if not exists public.roofing_marketplace_usage_events") && schema.includes("event_name text not null") && edge.includes('action === "track_event"') && edge.includes('from("roofing_marketplace_usage_events")')],
  ["limits analytics events to allow-listed names sections and sources", edge.includes("allowedEvents") && edge.includes("allowedSections") && edge.includes("allowedSources")],
  ["keeps analytics free of IP addresses or customer content", !/ip_address|contact_name|contact_email|contact_phone|message|description|photo_path|user_id/i.test(usageTableOnly)],
  ["does not change existing academy enquiry, trade-profile or partner records", !/roofing_project_enquiries|community_trade_profiles|roofing_partner_registrations/.test(schema)],
  ["includes a separate noindex owner moderation console", /name="robots" content="noindex,nofollow"/.test(ownerPage) && /Marketplace Owner Review/.test(ownerPage)],
  ["points the owner moderation page only at the isolated test project", ownerPage.includes("https://fmnmnpolngtchtdtexrl.supabase.co") && !ownerPage.includes("https://fhyhshakmvqwzdyannec.supabase.co")],
  ["uses only a publishable Supabase key in the owner browser page", /SUPABASE_PUBLISHABLE_KEY="sb_publishable_/.test(ownerPage) && !/SUPABASE_SERVICE_ROLE_KEY|POSTMARK_SERVER_TOKEN|MARKETPLACE_RETENTION_SECRET/.test(ownerPage)],
  ["does not persist owner authentication credentials or session", /persistSession:false/.test(ownerPage) && /autoRefreshToken:false/.test(ownerPage) && /detectSessionInUrl:false/.test(ownerPage)],
  ["owner moderation actions require a server-issued bearer session", /Authorization":"Bearer "\+session\.access_token/.test(ownerPage) && /api\("owner_list"\)/.test(ownerPage) && /api\("review_listing"/.test(ownerPage)],
  ["does not hardcode the owner user ID in browser code", !/MARKETPLACE_OWNER_USER_ID|87fca075-224a-4379-bafb-3a01e41890f4/.test(ownerPage)],
  ["provides approve and reject controls in owner moderation", /review\(item\.id,"approved"/.test(ownerPage) && /review\(item\.id,"rejected"/.test(ownerPage)],
  ["retention purge does not depend on a browser ingress IP header", edge.indexOf('if (action === "purge_retained_data")') < edge.indexOf('const ip = (req.headers.get("cf-connecting-ip")') && edge.includes("MARKETPLACE_RETENTION_SECRET")],
  ["retention query selects only records whose seven-day window has elapsed", edge.includes("retention_started_at.lte.") && edge.includes("expires_at.lte.")],
  ["uses a valid UK outward postcode example in the worker form", /placeholder="e\.g\. PO7, GU34 or SO15"/.test(page)],
];

for (const [name, passed] of checks) {
  assert.equal(passed, true, "FAIL: " + name);
  process.stdout.write("PASS " + name + "\n");
}
process.stdout.write("PASS " + checks.length + " marketplace preview checks\n");
