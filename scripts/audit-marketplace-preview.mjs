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
const inlineScripts = [...page.matchAll(/<script>([\\s\\S]*?)<\\/script>/g)];

assert.equal(new Set(tabNames).size, 5, "Expected five unique marketplace tabs");
assert.equal(new Set(panelNames).size, 5, "Expected five unique marketplace panels");
assert.deepEqual([...new Set(tabNames)], ["jobs", "customer", "contractors", "labour", "worker"]);
assert.deepEqual([...new Set(panelNames)], ["jobs", "customer", "contractors", "labour", "worker"]);
assert.equal(inlineScripts.length, 1, "Expected one controlled inline preview script");
new Script(inlineScripts[0][1], { filename: "marketplace-preview.inline.js" });
new Script(leads, { filename: "roofing-main-repair.js" });

const checks = [
  ["uses the official Flat Out logo", /assets\\/flat-out-built-up-roofing-logo\\.svg/.test(page)],
  ["keeps the marketplace in the branded black-and-gold design", /--gold:#d8ad5d/.test(page) && /--bg:#070707/.test(page)],
  ["has five distinct accessible marketplace journeys", /role="tablist"/.test(page) && tabNames.length === 5],
  ["pairs every tab with an existing panel", [...new Set(tabNames)].every((name) => panelNames.includes(name))],
  ["supports Arrow, Home and End keyboard navigation", /event\\.key==="ArrowRight"/.test(inlineScripts[0][1]) && /event\\.key==="ArrowLeft"/.test(inlineScripts[0][1]) && /event\\.key==="Home"/.test(inlineScripts[0][1]) && /event\\.key==="End"/.test(inlineScripts[0][1])],
  ["uses a roving tab stop for keyboard access", /tab\\.tabIndex=active\\?0:-1/.test(inlineScripts[0][1])],
  ["keeps guest customer posting explicit", /No account required in the planned customer journey/.test(page)],
  ["provides separate email and phone permission choices", /customer-email-ok/.test(page) && /customer-phone-ok/.test(page) && /worker-email-ok/.test(page) && /worker-phone-ok/.test(page)],
  ["validates phone contact only when selected", /if\\(phoneChecked&&!validPhone\\(phoneValue\\)\\)/.test(inlineScripts[0][1])],
  ["requests general postcode areas rather than full addresses", /outward postcode/i.test(page) && /Do not enter a full home address/.test(page)],
  ["supports local photo previews with object-URL cleanup", /URL\\.createObjectURL/.test(inlineScripts[0][1]) && /URL\\.revokeObjectURL/.test(inlineScripts[0][1])],
  ["limits local photo previews to four JPEG, PNG or WebP images up to 5 MB", /files\\.length>4/.test(inlineScripts[0][1]) && /5\\*1024\\*1024/.test(inlineScripts[0][1])],
  ["keeps preview forms demonstrative and non-submitting", /Preview only: no information has been sent, stored or published/.test(inlineScripts[0][1]) && !/<form\\b[^>]*\\baction\\s*=/i.test(page)],
  ["contains no browser-side network submission or analytics beacon", !/\\bfetch\\s*\\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(page)],
  ["does not expose service-role credentials in browser markup", !/SUPABASE_SERVICE_ROLE_KEY|POSTMARK_SERVER_TOKEN|MARKETPLACE_RATE_LIMIT_PEPPER/.test(page)],
  ["routes the existing Leads button to this isolated preview", /marketplace-preview\\.html\\?roof=/.test(leads)],
  ["keeps the current homepage artwork markup present", /page-panel/.test(index) && /assets\\/flat-out-built-up-roofing-logo\\.svg/.test(index)],
  ["stores marketplace records in a separate private schema", /create schema if not exists private/.test(schema)],
  ["enables RLS on all private marketplace tables", (schema.match(/enable row level security/gi) || []).length >= 5],
  ["revokes private schema and table access from browser roles", /revoke all on schema private from public, anon, authenticated/.test(schema) && /revoke all on all tables in schema private from public, anon, authenticated/.test(schema)],
  ["limits marketplace RPC execution to service_role", /grant execute on function public\\.marketplace_create_request\\(jsonb\\) to service_role/.test(schema) && /revoke all on function public\\.marketplace_create_request\\(jsonb\\) from public, anon, authenticated/.test(schema)],
  ["keeps marketplace photos in a private bucket", /values \\('marketplace-photos','marketplace-photos',false/.test(schema)],
  ["uses a peppered server-side rate-limit key", /MARKETPLACE_RATE_LIMIT_PEPPER/.test(edge) && /SHA-256/.test(edge)],
  ["rejects requests from origins outside the configured site origin", /origin !== allowedOrigin/.test(edge) && /Access-Control-Allow-Origin/.test(edge)],
  ["uses Supabase service credentials only inside the Edge Function", /SUPABASE_SERVICE_ROLE_KEY/.test(edge)],
  ["uses the server-only rate-limit RPC before accepting guest submissions", /db\\.rpc\\("marketplace_consume_rate_limit"/.test(edge)],
];

for (const [name, passed] of checks) {
  assert.equal(passed, true, "FAIL: " + name);
  process.stdout.write("PASS " + name + "\\n");
}
process.stdout.write("PASS " + checks.length + " marketplace preview checks\\n");
