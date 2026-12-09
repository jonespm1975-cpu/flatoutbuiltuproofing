import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const page = read("../marketplace-preview.html");
const leads = read("../roofing-main-repair.js");
const index = read("../index.html");
const schema = read("../supabase/preview/marketplace_schema.sql");
const edge = read("../supabase/preview/marketplace-intake-preview/index.ts");

const tabNames = [...page.matchAll(/data-tab="([^"]+)"/g)].map((match) => match[1]);
const panelNames = [...page.matchAll(/id="panel-([^"]+)"/g)].map((match) => match[1]);
const inlineScripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];

assert.equal(new Set(tabNames).size, 5, "Expected five unique marketplace tabs");
assert.equal(new Set(panelNames).size, 5, "Expected five unique marketplace panels");
assert.deepEqual([...new Set(tabNames)], ["jobs", "customer", "contractors", "labour", "worker"]);
assert.deepEqual([...new Set(panelNames)], ["jobs", "contractors", "customer", "labour", "worker"]);
assert.equal(inlineScripts.length, 1, "Expected one controlled inline preview script");
new Script(inlineScripts[0][1], { filename: "marketplace-preview.inline.js" });
new Script(leads, { filename: "roofing-main-repair.js" });

const checks = [
  ["uses the official Flat Out logo", /assets\/flat-out-built-up-roofing-logo\.svg/.test(page)],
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
  ["limits local photo previews to four JPEG, PNG or WebP images up to 5 MB", /files\.length>4/.test(inlineScripts[0][1]) && /5\*1024\*1024/.test(inlineScripts[0][1])],
  ["keeps preview forms demonstrative and non-submitting", /Preview only: no information has been sent, stored or published/.test(inlineScripts[0][1]) && !/<form\b[^>]*\baction\s*=/i.test(page)],
  ["contains no browser-side network submission or analytics beacon", !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(page)],
  ["does not expose service-role credentials in browser markup", !/SUPABASE_SERVICE_ROLE_KEY|POSTMARK_SERVER_TOKEN|MARKETPLACE_RATE_LIMIT_PEPPER/.test(page)],
  ["routes the existing Leads button to this isolated preview", /marketplace-preview\.html\?roof=/.test(leads)],
  ["keeps the existing four-page homepage and artwork markup intact", /page-panel/.test(index) && /id="stack"/.test(index) && /data:image\/webp;base64,/.test(index)],
  ["uses separate marketplace listing, contact and moderation tables", /create table if not exists public\\.roofing_marketplace_listings/.test(schema) && /create table if not exists public\\.roofing_marketplace_contacts/.test(schema) && /create table if not exists public\\.roofing_marketplace_moderation_audit/.test(schema)],
  ["enables RLS on all private marketplace records", (schema.match(/enable row level security/gi) || []).length >= 3],
  ["revokes browser-role access to private marketplace records", /revoke all on schema private from public, anon, authenticated/.test(schema) && /revoke all on public\\.roofing_marketplace_listings from anon, authenticated, public/.test(schema) && /revoke all on public\\.roofing_marketplace_contacts from anon, authenticated, public/.test(schema)],
  ["restricts rate-limit and moderation RPC execution to service_role", /grant execute on function public\\.marketplace_allow_request/.test(schema) && /grant execute on function public\\.marketplace_review_listing/.test(schema) && /revoke all on function public\\.marketplace_review_listing/.test(schema)],
  ["uses a private photo bucket and fails closed on unsafe existing bucket settings", /values \\('roofing-marketplace-private', 'roofing-marketplace-private', false/.test(schema) && /file_size_limit is not null/.test(schema) && /RAISE EXCEPTION 'roofing-marketplace-private bucket/.test(schema)],
  ["uses a peppered server-side rate key and trusted Supabase ingress IP only", /MARKETPLACE_RATE_LIMIT_PEPPER/.test(edge) && /sha256\\(ratePepper \\+ ":" \\+ action \\+ ":" \\+ ip\\)/.test(edge) && /cf-connecting-ip/.test(edge) && !/x-forwarded-for|x-real-ip/.test(edge)],
  ["checks the official website origin", /origin && origin !== SITE_ORIGIN/.test(edge) && /Access-Control-Allow-Origin/.test(edge)],
  ["keeps the Supabase service key inside the Edge Function", /SUPABASE_SERVICE_ROLE_KEY/.test(edge) && !/SUPABASE_SERVICE_ROLE_KEY/.test(page)],
  ["publishes only approved, unexpired listings without private contact fields", /action === "list"/.test(edge) && /eq\\("status", "approved"\\)/.test(edge) && /gt\\("expires_at"/.test(edge) && !/contact_name|contact_email|contact_phone/.test(edge.match(/if \\(action === "list"\\)[\\s\\S]*?if \\(action === "owner_list"\\)/)?.[0] || "")],
  ["keeps the private owner queue behind a verified owner JWT and server-side owner ID", /action === "owner_list"/.test(edge) && /admin\\.auth\\.getUser\\(token\\)/.test(edge) && /MARKETPLACE_OWNER_USER_ID/.test(edge)],
  ["returns customer phone details only after explicit phone-contact permission", /contactMethod === "phone" && \\(!listing\\.allow_phone_contact \\|\\| !listing\\.contact_phone\\)/.test(edge) && /contact_method: "phone", phone: listing\\.contact_phone/.test(edge)],
  ["sends email contact only when the listing explicitly permits it", /contactMethod === "email" && \\(!listing\\.allow_email_contact \\|\\| !listing\\.contact_email\\)/.test(edge) && /api\\.postmarkapp\\.com\\/email/.test(edge)],
  ["uses Postmark only and disables open/link tracking", /api\\.postmarkapp\\.com\\/email/.test(edge) && /TrackOpens: false/.test(edge) && /TrackLinks: "None"/.test(edge) && !/resend/i.test(edge)],
  ["keeps Postmark network requests bounded", /AbortSignal\\.timeout\\(8000\\)/.test(edge)],
  ["validates photo count, size, MIME and image signatures", /MAX_FILES = 4/.test(edge) && /MAX_FILE_BYTES = 4 \\* 1024 \\* 1024/.test(edge) && /validImage/.test(edge)],
  ["starts seven-day retention after terminal moderation or expiry", /retention_started_at/.test(schema) && /private_data_purged_at/.test(schema) && /7 \\* 24 \\* 60 \\* 60 \\* 1000/.test(edge)],
  ["retention requires a server-only secret and removes photos, messages and all contact fields", /MARKETPLACE_RETENTION_SECRET/.test(edge) && /storage\\.from\\(BUCKET\\)\\.remove\\(paths\\)/.test(edge) && /roofing_marketplace_contacts/.test(edge) && /contact_phone: null/.test(edge) && /allow_phone_contact: false/.test(edge)],
  ["uses atomic moderation status changes with audit records", /marketplace_review_listing/.test(edge) && /marketplace_review_listing/.test(schema) && /roofing_marketplace_moderation_audit/.test(schema)],
  ["validates email and phone contact choices independently at submission", /allowEmailContact/.test(edge) && /allowPhoneContact/.test(edge) && /phoneOk\\(contactPhone\\)/.test(edge) && /emailOk\\(contactEmail\\)/.test(edge)],
  ["does not change existing academy enquiry, trade-profile or partner records", !/roofing_project_enquiries|community_trade_profiles|roofing_partner_registrations/.test(schema)],
];

for (const [name, passed] of checks) {
  assert.equal(passed, true, "FAIL: " + name);
  process.stdout.write("PASS " + name + "\n");
}
process.stdout.write("PASS " + checks.length + " marketplace preview checks\n");
