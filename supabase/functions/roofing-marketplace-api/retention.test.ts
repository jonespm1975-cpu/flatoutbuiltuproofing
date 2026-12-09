import {
  getMarketplacePhotoPaths,
  marketplaceHmacSha256,
  isMarketplaceRetentionEligible,
  isMarketplaceRetentionSecretValid,
  MARKETPLACE_RETENTION_WINDOW_MS,
} from "./retention.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const listingId = "123e4567-e89b-42d3-a456-426614174000";
const photoId = "123e4567-e89b-42d3-a456-426614174001";

Deno.test("retention eligibility starts seven days after a closed or rejected listing", () => {
  const now = Date.parse("2026-12-09T12:00:00.000Z");
  const due = new Date(now - MARKETPLACE_RETENTION_WINDOW_MS).toISOString();
  const oneMillisecondTooNew = new Date(now - MARKETPLACE_RETENTION_WINDOW_MS + 1).toISOString();
  assert(isMarketplaceRetentionEligible(due, "2027-02-07T00:00:00.000Z", now), "exact seven-day boundary must be due");
  assert(!isMarketplaceRetentionEligible(oneMillisecondTooNew, "2027-02-07T00:00:00.000Z", now), "data newer than seven days must not be due");
});

Deno.test("an expired listing uses expires_at when no moderation retention timestamp exists", () => {
  const now = Date.parse("2026-12-09T12:00:00.000Z");
  const expiredSevenDaysAgo = new Date(now - MARKETPLACE_RETENTION_WINDOW_MS).toISOString();
  assert(isMarketplaceRetentionEligible(null, expiredSevenDaysAgo, now), "expired listing should enter retention");
  assert(!isMarketplaceRetentionEligible(null, new Date(now).toISOString(), now), "recent expiry must not be purged");
});

Deno.test("invalid or missing dates never qualify for deletion", () => {
  const now = Date.parse("2026-12-09T12:00:00.000Z");
  assert(!isMarketplaceRetentionEligible(null, "not-a-date", now), "invalid expiry must fail closed");
  assert(!isMarketplaceRetentionEligible("not-a-date", "2020-01-01T00:00:00.000Z", now), "invalid moderation timestamp must fail closed");
});

Deno.test("retention worker secret comparison accepts only the exact non-empty secret", () => {
  assert(isMarketplaceRetentionSecretValid("a-long-random-secret", "a-long-random-secret"), "matching secret should pass");
  assert(!isMarketplaceRetentionSecretValid("", ""), "empty secret must fail closed");
  assert(!isMarketplaceRetentionSecretValid("a-long-random-secret", "a-long-random-secreT"), "different secret must fail");
  assert(!isMarketplaceRetentionSecretValid("a-long-random-secret", "short"), "different length must fail");
});

Deno.test("photo deletion accepts only unique files inside the matching listing folder", () => {
  const valid = listingId + "/" + photoId + ".jpg";
  const paths = getMarketplacePhotoPaths(listingId, [
    valid, valid,
    listingId + "/../private.png",
    listingId + "/nested/" + photoId + ".png",
    listingId + "/other.exe",
    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/" + photoId + ".webp",
    null,
  ]);
  assert(paths.length === 1 && paths[0] === valid, "only one unique, correctly scoped image should survive");
  assert(getMarketplacePhotoPaths("not-a-uuid", [valid]).length === 0, "invalid listing ID must produce no deletion paths");
});

Deno.test("rate-limit HMAC is keyed, deterministic and does not expose a plain IP hash", async () => {
  const first = await marketplaceHmacSha256("secret-key-one", "contact:192.0.2.10");
  const repeat = await marketplaceHmacSha256("secret-key-one", "contact:192.0.2.10");
  const rotated = await marketplaceHmacSha256("secret-key-two", "contact:192.0.2.10");
  const otherIp = await marketplaceHmacSha256("secret-key-one", "contact:192.0.2.11");
  assert(first === repeat, "same key and input should produce the same fingerprint");
  assert(first !== rotated, "rotating the key should change fingerprints");
  assert(first !== otherIp, "different client inputs should produce different fingerprints");
});
