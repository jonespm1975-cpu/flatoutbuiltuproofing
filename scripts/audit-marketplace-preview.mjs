import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const page = read("../marketplace-preview.html");
const leads = read("../roofing-main-repair.js");
const schema = read("../supabase/preview/marketplace_schema.sql");
const edge = read("../supabase/preview/marketplace-intake-preview/index.ts");

const checks = [
  ["uses the official Flat Out logo", /assets\/flat-out-built-up-roofing-logo\.svg/.test(page)],
  ["includes four distinct marketplace journeys", ["jobs","customer","contractors","labour","worker"].every((name) => page.includes('data-tab="' + name + '"'))],
  ["offers guest customer posting", /No account required in the planned customer journey/.test(page)],
  ["has private-contact consent choices", /customer-email-ok/.test(page) && /customer-phone-ok/.test(page)],
  ["supports local roof photo previews", /customer-photo-preview/.test(page) && /URL\.createObjectURL/.test(page)],
  ["enforces the four-photo and 5 MB preview limits", /files\.length>4/.test(page) && /5\*1024\*1024/.test(page)],
  ["does not submit preview forms to a live endpoint", !/\bfetch\s*\(|supabase\.from\s*\(|supabase\.rpc\s*\(/.test(page)],
  ["routes the existing Leads call-to-action to the marketplace", /marketplace-preview\.html\?roof=/.test(leads)],
  ["stores marketplace data in a private schema", /create schema if not exists private/.test(schema)],
  ["revokes browser access to private records", /revoke all on schema private from public, anon, authenticated/.test(schema)],
  ["uses service-role-only write functions", /grant execute on function public\.marketplace_create_request\(jsonb\) to service_role/.test(schema)],
  ["keeps the photo bucket private", /values \('marketplace-photos','marketplace-photos',false/.test(schema)],
  ["uses corrected server-side public rate-limit RPC", /db\.rpc\("marketplace_consume_rate_limit"/.test(edge)],
  ["does not expose the service key in the preview page", !/SUPABASE_SERVICE_ROLE_KEY/.test(page)],
];

for (const [name, passed] of checks) {
  assert.equal(passed, true, "FAIL: " + name);
  process.stdout.write("PASS " + name + "\n");
}
process.stdout.write("PASS " + checks.length + " marketplace preview checks\n");
